from flask import Blueprint, g, jsonify, request
from psycopg.errors import CheckViolation, ForeignKeyViolation

from ..auth import require_user
from ..db import mongo, postgres

bicicletas = Blueprint("bicicletas", __name__)

TIPOS_VALIDOS = {
    "urbana",
    "montaña",
    "ruta",
    "electrica",
    "plegable",
    "hibrida",
    "otra",
}


def _clean_str(body: dict, key: str, max_len: int) -> str | None:
    val = body.get(key)
    if val is None:
        return None
    if not isinstance(val, str):
        raise ValueError(f"El campo '{key}' debe ser texto.")
    cleaned = val.strip()
    if not cleaned:
        return None
    if "\x00" in cleaned:
        raise ValueError(f"El campo '{key}' contiene caracteres inválidos.")
    if len(cleaned) > max_len:
        raise ValueError(f"El campo '{key}' excede el máximo de {max_len} caracteres.")
    return cleaned


def _validar_payload(body: dict, *, parcial: bool = False) -> dict:
    if not isinstance(body, dict):
        raise ValueError("El cuerpo de la petición debe ser un objeto JSON.")

    datos = {}

    if not parcial or "tipo" in body:
        tipo = body.get("tipo")
        if not isinstance(tipo, str) or tipo.strip().lower() not in TIPOS_VALIDOS:
            raise ValueError(
                "Tipo de bicicleta inválido. Valores permitidos: "
                + ", ".join(sorted(TIPOS_VALIDOS))
                + "."
            )
        datos["tipo"] = tipo.strip().lower()

    for campo, max_len in (("nombre", 100), ("marca", 80), ("modelo", 80), ("rodada", 20)):
        if not parcial or campo in body:
            datos[campo] = _clean_str(body, campo, max_len)

    if "activa" in body:
        if not isinstance(body["activa"], bool):
            raise ValueError("El campo 'activa' debe ser booleano (true/false).")
        datos["activa"] = body["activa"]
    elif not parcial:
        datos["activa"] = True

    return datos


@bicicletas.get("")
@bicicletas.get("/")
@require_user
def listar_bicicletas():
    """Lista todas las bicicletas del usuario autenticado."""
    usuario_id = g.usuario["usuario_id"]
    solo_activas = request.args.get("activas") == "1"

    query = """
        SELECT bicicleta_id, usuario_id, nombre, tipo, marca, modelo, rodada, activa, creada_en
        FROM public.bicicleta
        WHERE usuario_id = %s
    """
    params = [usuario_id]

    if solo_activas:
        query += " AND activa = TRUE"

    query += " ORDER BY activa DESC, bicicleta_id DESC"

    rows = postgres().execute(query, params).fetchall()
    return jsonify(bicicletas=rows), 200


@bicicletas.get("/<int:bicicleta_id>")
@require_user
def obtener_bicicleta(bicicleta_id: int):
    """Obtiene el detalle de una bicicleta específica del usuario."""
    usuario_id = g.usuario["usuario_id"]
    bici = postgres().execute(
        """
        SELECT bicicleta_id, usuario_id, nombre, tipo, marca, modelo, rodada, activa, creada_en
        FROM public.bicicleta
        WHERE bicicleta_id = %s AND usuario_id = %s
        """,
        (bicicleta_id, usuario_id),
    ).fetchone()

    if not bici:
        return jsonify(error="Bicicleta no encontrada."), 404

    return jsonify(bicicleta=bici), 200


@bicicletas.post("")
@bicicletas.post("/")
@require_user
def crear_bicicleta():
    """Registra una nueva bicicleta en PostgreSQL para el usuario en sesión."""
    body = request.get_json(silent=True)
    try:
        datos = _validar_payload(body, parcial=False)
    except ValueError as err:
        return jsonify(error=str(err)), 400

    usuario_id = g.usuario["usuario_id"]

    try:
        nueva = postgres().execute(
            """
            INSERT INTO public.bicicleta (usuario_id, nombre, tipo, marca, modelo, rodada, activa)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            RETURNING bicicleta_id, usuario_id, nombre, tipo, marca, modelo, rodada, activa, creada_en
            """,
            (
                usuario_id,
                datos["nombre"],
                datos["tipo"],
                datos["marca"],
                datos["modelo"],
                datos["rodada"],
                datos["activa"],
            ),
        ).fetchone()
    except (CheckViolation, ForeignKeyViolation):
        return jsonify(error="Los datos no cumplen las restricciones de la base de datos."), 400

    return jsonify(bicicleta=nueva), 201


@bicicletas.put("/<int:bicicleta_id>")
@require_user
def editar_bicicleta(bicicleta_id: int):
    """Actualiza los datos de una bicicleta existente del usuario."""
    body = request.get_json(silent=True)
    try:
        datos = _validar_payload(body, parcial=True)
    except ValueError as err:
        return jsonify(error=str(err)), 400

    if not datos:
        return jsonify(error="No se enviaron campos válidos para actualizar."), 400

    usuario_id = g.usuario["usuario_id"]
    columnas = [f"{col} = %s" for col in datos]
    valores = list(datos.values()) + [bicicleta_id, usuario_id]

    try:
        actualizada = postgres().execute(
            f"""
            UPDATE public.bicicleta
            SET {", ".join(columnas)}
            WHERE bicicleta_id = %s AND usuario_id = %s
            RETURNING bicicleta_id, usuario_id, nombre, tipo, marca, modelo, rodada, activa, creada_en
            """,
            valores,
        ).fetchone()
    except CheckViolation:
        return jsonify(error="Tipo de bicicleta inválido según el esquema."), 400

    if not actualizada:
        return jsonify(error="Bicicleta no encontrada."), 404

    return jsonify(bicicleta=actualizada), 200


@bicicletas.delete("/<int:bicicleta_id>")
@require_user
def eliminar_bicicleta(bicicleta_id: int):
    """
    Elimina una bicicleta.
    Integridad híbrida (SQL + NoSQL): si la bicicleta tiene recorridos asociados en MongoDB,
    se desactiva (borrado lógico) para conservar el historial GPS. Si no tiene recorridos,
    se elimina físicamente de PostgreSQL.
    """
    usuario_id = g.usuario["usuario_id"]
    conn = postgres()

    existente = conn.execute(
        "SELECT bicicleta_id FROM public.bicicleta WHERE bicicleta_id = %s AND usuario_id = %s",
        (bicicleta_id, usuario_id),
    ).fetchone()

    if not existente:
        return jsonify(error="Bicicleta no encontrada."), 404

    tiene_recorridos = (
        mongo().recorridos.count_documents({"bicicleta_id": bicicleta_id}, limit=1) > 0
    )

    if tiene_recorridos:
        conn.execute(
            "UPDATE public.bicicleta SET activa = FALSE WHERE bicicleta_id = %s AND usuario_id = %s",
            (bicicleta_id, usuario_id),
        )
        return jsonify(
            mensaje="La bicicleta tiene recorridos registrados en MongoDB; se marcó como inactiva.",
            borrado_logico=True,
        ), 200

    conn.execute(
        "DELETE FROM public.bicicleta WHERE bicicleta_id = %s AND usuario_id = %s",
        (bicicleta_id, usuario_id),
    )
    return jsonify(
        mensaje="Bicicleta eliminada permanentemente.",
        borrado_logico=False,
    ), 200

# Agrega las operaciones con @bicicletas.get(""), @bicicletas.post(""), etc.
# Usa g.usuario["usuario_id"] y backend.db.postgres() para consultar PostgreSQL.
