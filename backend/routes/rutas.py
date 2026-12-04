"""CRUD de rutas ciclistas, guardadas en la colección ``rutas`` de MongoDB.

Reglas de acceso:
- Cada persona ve sus propias rutas y las rutas públicas y activas de las demás.
- Solo quien creó una ruta puede editarla o borrarla.
- ``creada_por`` sale siempre de la sesión; nunca se acepta del cuerpo de la petición.
- Las calificaciones, los tramos y los puntos de interés no se editan aquí.

Los documentos cumplen el validador ``$jsonSchema`` de ``rutas`` definido en
DDLciclistappNORELACIONAL.js (ubicaciones GeoJSON en orden [longitud, latitud]).
"""
import math
from datetime import datetime, timezone

from bson import ObjectId
from bson.errors import InvalidId
from flask import Blueprint, current_app, g, jsonify, request
from pymongo import ReturnDocument
from pymongo.errors import PyMongoError

from ..auth import json_fields, require_session
from ..db import mongo

rutas = Blueprint("rutas", __name__)
rutas.before_request(require_session)

DIFICULTADES = ("facil", "media", "dificil")
ALCANCES = ("todas", "mias", "publicas")
OBLIGATORIOS = (
    "nombre", "latitud_inicio", "longitud_inicio", "latitud_fin", "longitud_fin",
    "distancia_m", "dificultad",
)
MAX_RUTAS = 200


def error(mensaje, codigo=400):
    return jsonify(error=mensaje), codigo


# --- Validación -------------------------------------------------------------

def numero(valor):
    """Número finito. Los booleanos no cuentan como número."""
    if isinstance(valor, bool) or not isinstance(valor, (int, float)):
        return None
    try:
        valor = float(valor)
    except OverflowError:
        return None
    return valor if math.isfinite(valor) else None


def entero(valor, minimo, maximo):
    n = numero(valor)
    if n is None or not n.is_integer() or not minimo <= n <= maximo:
        return None
    return int(n)


def texto(valor, minimo, maximo):
    if not isinstance(valor, str) or "\x00" in valor:
        return None
    valor = valor.strip()
    return valor if minimo <= len(valor) <= maximo else None


def leer(body, completo):
    """Valida el JSON recibido y devuelve ``(datos, errores)``.

    Solo pasan los campos editables (lista blanca). Con ``completo=True`` (alta) se exigen
    los obligatorios; si no (edición) solo se cambian los campos enviados.
    """
    datos, errores = {}, []
    if completo:
        faltan = [campo for campo in OBLIGATORIOS if campo not in body]
        if faltan:
            return {}, ["Faltan campos obligatorios: " + ", ".join(faltan) + "."]

    if "nombre" in body:
        nombre = texto(body["nombre"], 2, 120)
        if nombre is None:
            errores.append("El nombre debe tener entre 2 y 120 caracteres.")
        else:
            datos["nombre"] = nombre

    if "descripcion" in body:
        if body["descripcion"] is None:
            datos["descripcion"] = None
        else:
            descripcion = texto(body["descripcion"], 0, 1000)
            if descripcion is None:
                errores.append("La descripción admite hasta 1000 caracteres.")
            else:
                datos["descripcion"] = descripcion or None

    for punto in ("inicio", "fin"):
        clave_lat, clave_lng = "latitud_" + punto, "longitud_" + punto
        if clave_lat not in body and clave_lng not in body:
            continue
        if clave_lat not in body or clave_lng not in body:
            errores.append("Envía la latitud y la longitud del punto de %s juntas." % punto)
            continue
        lat, lng = numero(body[clave_lat]), numero(body[clave_lng])
        if lat is None or lng is None or not -90 <= lat <= 90 or not -180 <= lng <= 180:
            errores.append(
                "Revisa el punto de %s: la latitud va de -90 a 90 y la longitud de -180 a 180." % punto
            )
        else:
            datos["ubicacion_" + punto] = {"type": "Point", "coordinates": [round(lng, 6), round(lat, 6)]}

    if "distancia_m" in body:
        distancia = numero(body["distancia_m"])
        distancia = round(distancia, 2) if distancia is not None else None
        if distancia is None or not 0.01 <= distancia <= 1_000_000:
            errores.append("La distancia debe estar entre 0.01 m y 1,000 km.")
        else:
            datos["distancia_m"] = distancia

    if "duracion_estimada_min" in body:
        if body["duracion_estimada_min"] is None:
            datos["duracion_estimada_min"] = None
        else:
            minutos = entero(body["duracion_estimada_min"], 1, 100_000)
            if minutos is None:
                errores.append("La duración estimada debe ser un número entero de minutos (1 o más).")
            else:
                datos["duracion_estimada_min"] = minutos

    if "dificultad" in body:
        if body["dificultad"] not in DIFICULTADES:
            errores.append("La dificultad debe ser facil, media o dificil.")
        else:
            datos["dificultad"] = body["dificultad"]

    for campo in ("publica", "activa"):
        if campo in body:
            if not isinstance(body[campo], bool):
                errores.append("%s debe ser verdadero o falso." % campo)
            else:
                datos[campo] = body[campo]

    return datos, errores


# --- Acceso a datos ---------------------------------------------------------

def usuario_id():
    return g.usuario["usuario_id"]


def visibles():
    """Rutas que puede ver la persona en sesión: las suyas y las públicas activas de otras."""
    return {"$or": [{"creada_por": usuario_id()}, {"publica": True, "activa": True}]}


def buscar(ruta_id):
    """Ruta visible con ese id, o None si no existe, el id no es válido o no puede verla."""
    try:
        oid = ObjectId(ruta_id)
    except (InvalidId, TypeError):
        return None
    return mongo().rutas.find_one({"_id": oid, **visibles()})


def serializar(doc):
    def coordenadas(clave):
        try:
            lng, lat = doc[clave]["coordinates"]
            return lat, lng
        except (KeyError, TypeError, ValueError):
            return None, None

    lat_ini, lng_ini = coordenadas("ubicacion_inicio")
    lat_fin, lng_fin = coordenadas("ubicacion_fin")
    puntajes = [
        c["puntuacion"] for c in doc.get("calificaciones") or []
        if isinstance(c, dict) and isinstance(c.get("puntuacion"), (int, float))
    ]
    creada = doc.get("creada_en")
    if isinstance(creada, datetime):
        if creada.tzinfo is None:  # PyMongo devuelve fechas UTC sin zona
            creada = creada.replace(tzinfo=timezone.utc)
        creada = creada.isoformat()
    else:
        creada = None
    return {
        "id": str(doc["_id"]),
        "nombre": doc.get("nombre"),
        "descripcion": doc.get("descripcion"),
        "latitud_inicio": lat_ini,
        "longitud_inicio": lng_ini,
        "latitud_fin": lat_fin,
        "longitud_fin": lng_fin,
        "distancia_m": doc.get("distancia_m"),
        "duracion_estimada_min": doc.get("duracion_estimada_min"),
        "dificultad": doc.get("dificultad"),
        "publica": bool(doc.get("publica")),
        "activa": bool(doc.get("activa")),
        "creada_en": creada,
        "es_mia": doc.get("creada_por") == usuario_id(),
        "num_calificaciones": len(puntajes),
        "calificacion_promedio": round(sum(puntajes) / len(puntajes), 1) if puntajes else None,
    }


def ruta_propia(ruta_id):
    """Devuelve ``(doc, None)`` si es suya o ``(None, respuesta_de_error)`` si no puede tocarla."""
    doc = buscar(ruta_id)
    if doc is None:
        return None, error("No se encontró la ruta.", 404)
    if doc.get("creada_por") != usuario_id():
        return None, error("Solo puedes modificar tus propias rutas.", 403)
    return doc, None


# --- Operaciones ------------------------------------------------------------

@rutas.get("")
def listar():
    alcance = request.args.get("alcance", "todas")
    if alcance not in ALCANCES:
        return error("El alcance debe ser todas, mias o publicas.")
    filtro = {
        "todas": visibles(),
        "mias": {"creada_por": usuario_id()},
        "publicas": {"publica": True, "activa": True},
    }[alcance]
    docs = mongo().rutas.find(filtro).sort("creada_en", -1).limit(MAX_RUTAS)
    return jsonify(rutas=[serializar(doc) for doc in docs])


@rutas.get("/<ruta_id>")
def ver(ruta_id):
    doc = buscar(ruta_id)
    if doc is None:
        return error("No se encontró la ruta.", 404)
    return jsonify(ruta=serializar(doc))


@rutas.post("")
def crear():
    datos, errores = leer(json_fields(), completo=True)
    if errores:
        return error(" ".join(errores))
    doc = {
        "descripcion": None,
        "duracion_estimada_min": None,
        "publica": False,
        "activa": True,
        **datos,
        # Estos campos nunca vienen del cliente.
        "creada_por": usuario_id(),
        "creada_en": datetime.now(timezone.utc),
        "tramos_secuencia": [],
        "puntos_interes_secuencia": [],
        "calificaciones": [],
    }
    mongo().rutas.insert_one(doc)  # agrega doc["_id"]
    return jsonify(ruta=serializar(doc)), 201


@rutas.route("/<ruta_id>", methods=["PUT", "PATCH"])
def editar(ruta_id):
    doc, fallo = ruta_propia(ruta_id)
    if fallo:
        return fallo
    datos, errores = leer(json_fields(), completo=False)
    if errores:
        return error(" ".join(errores))
    if not datos:
        return error("No se envió ningún campo para modificar.")
    # El filtro repite creada_por: aunque la ruta cambie de dueña entre la lectura y la escritura,
    # nadie modifica una ruta ajena.
    actualizada = mongo().rutas.find_one_and_update(
        {"_id": doc["_id"], "creada_por": usuario_id()},
        {"$set": datos},
        return_document=ReturnDocument.AFTER,
    )
    if actualizada is None:
        return error("No se encontró la ruta.", 404)
    return jsonify(ruta=serializar(actualizada))


@rutas.delete("/<ruta_id>")
def borrar(ruta_id):
    doc, fallo = ruta_propia(ruta_id)
    if fallo:
        return fallo
    db = mongo()
    # Otras colecciones guardan el _id de la ruta. Se limpian antes de borrarla para no dejar
    # referencias rotas: sin ruta, los favoritos no tienen sentido; los recorridos se conservan
    # como recorridos libres y las notificaciones pasan a ser avisos de sistema.
    db.rutas_favoritas.delete_many({"ruta_id": doc["_id"]})
    db.recorridos.update_many({"ruta_id": doc["_id"]}, {"$set": {"ruta_id": None}})
    db.notificaciones.update_many(
        {"tipo": "ruta", "referencia_mongo_id": doc["_id"]},
        {"$set": {"tipo": "sistema", "referencia_mongo_id": None}},
    )
    if db.rutas.delete_one({"_id": doc["_id"], "creada_por": usuario_id()}).deleted_count == 0:
        return error("No se encontró la ruta.", 404)
    return current_app.response_class(status=204)


@rutas.errorhandler(PyMongoError)
def mongo_no_disponible(excepcion):
    current_app.logger.exception("Error de MongoDB en /api/rutas")
    return error("No se pudo acceder a MongoDB. Intenta de nuevo en unos minutos.", 503)
