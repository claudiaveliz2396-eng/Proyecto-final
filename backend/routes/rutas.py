"""CRUD de rutas ciclistas, guardadas en la colección ``rutas`` de MongoDB.

Reglas de acceso:
- Cada persona ve sus propias rutas y las rutas públicas y activas de las demás.
- Su creador puede editarla o borrarla. Un administrador puede gestionar todas las rutas.
- ``creada_por`` sale siempre de la sesión; nunca se acepta del cuerpo de la petición.
- Las reseñas se guardan por cuenta. Los tramos y los puntos de interés no se editan aquí.

Los documentos cumplen el validador ``$jsonSchema`` de ``rutas`` definido en
DDLciclistappNORELACIONAL.js (ubicaciones GeoJSON en orden [longitud, latitud]).
"""
import math
from datetime import datetime, timezone

from bson import ObjectId
from bson.errors import InvalidId
from flask import Blueprint, current_app, g, jsonify, request
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError, PyMongoError

from ..auth import json_fields, require_session
from ..db import mongo

rutas = Blueprint("rutas", __name__)
rutas.before_request(require_session)

DIFICULTADES = ("facil", "media", "dificil")
ALCANCES = ("todas", "mias", "publicas", "favoritas")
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


def es_administrador():
    return "administrador" in g.usuario.get("roles", ())


def buscar(ruta_id, *, gestion=False):
    """Busca la ruta respetando la visibilidad del usuario y el permiso de gestión."""
    try:
        oid = ObjectId(ruta_id)
    except (InvalidId, TypeError):
        return None
    filtro = {} if gestion and es_administrador() else visibles()
    return mongo().rutas.find_one({"_id": oid, **filtro})


def clave_favorita(ruta_oid):
    return {"usuario_id": usuario_id(), "ruta_id": ruta_oid}


def fecha_iso(fecha):
    if not isinstance(fecha, datetime):
        return None
    if fecha.tzinfo is None:  # PyMongo devuelve fechas UTC sin zona.
        fecha = fecha.replace(tzinfo=timezone.utc)
    return fecha.isoformat()


def calificaciones(doc):
    return [
        resena for resena in doc.get("calificaciones") or []
        if isinstance(resena, dict) and type(resena.get("puntuacion")) in (int, float)
    ]


def resumen_calificaciones(resenas):
    cantidad = len(resenas)
    promedio = sum(r["puntuacion"] for r in resenas) / cantidad if cantidad else None
    return {
        "num_calificaciones": cantidad,
        "calificacion_promedio": round(promedio, 1) if promedio is not None else None,
    }


def propia_o_publica(doc):
    return doc.get("creada_por") == usuario_id() or bool(doc.get("publica") and doc.get("activa"))


def serializar(doc, favorita=False):
    def coordenadas(clave):
        try:
            lng, lat = doc[clave]["coordinates"]
            return lat, lng
        except (KeyError, TypeError, ValueError):
            return None, None

    lat_ini, lng_ini = coordenadas("ubicacion_inicio")
    lat_fin, lng_fin = coordenadas("ubicacion_fin")
    es_mia = doc.get("creada_por") == usuario_id()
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
        "creada_en": fecha_iso(doc.get("creada_en")),
        "es_mia": es_mia,
        "puede_editar": es_mia or es_administrador(),
        "puede_favorita": propia_o_publica(doc),
        "es_favorita": favorita,
        **resumen_calificaciones(calificaciones(doc)),
    }


def ruta_editable(ruta_id):
    doc = buscar(ruta_id, gestion=True)
    if doc is None:
        return None, error("No se encontró la ruta.", 404)
    if doc.get("creada_por") != usuario_id() and not es_administrador():
        return None, error("Solo puedes modificar tus propias rutas.", 403)
    return doc, None


# --- Operaciones ------------------------------------------------------------

@rutas.get("")
def listar():
    alcance = request.args.get("alcance", "todas")
    if alcance not in ALCANCES:
        return error("El alcance debe ser todas, mias, publicas o favoritas.")
    db = mongo()
    favoritos = {doc["ruta_id"] for doc in db.rutas_favoritas.find({"usuario_id": usuario_id()})}
    filtro = {
        "todas": {} if es_administrador() else visibles(),
        "mias": {"creada_por": usuario_id()},
        "publicas": {"publica": True, "activa": True},
        "favoritas": {**visibles(), "_id": {"$in": list(favoritos)}},
    }[alcance]
    docs = db.rutas.find(filtro).sort("creada_en", -1).limit(MAX_RUTAS)
    return jsonify(rutas=[serializar(doc, doc["_id"] in favoritos) for doc in docs])


@rutas.get("/<ruta_id>")
def ver(ruta_id):
    doc = buscar(ruta_id, gestion=True)
    if doc is None:
        return error("No se encontró la ruta.", 404)
    favorita = mongo().rutas_favoritas.find_one(clave_favorita(doc["_id"])) is not None
    return jsonify(ruta=serializar(doc, favorita))


def respuesta_resenas(doc):
    calificaciones_ruta = calificaciones(doc)
    resenas = [
        {
            "puntuacion": resena["puntuacion"],
            "comentario": resena.get("comentario"),
            "creada_en": fecha_iso(resena.get("creada_en")),
            "es_mia": resena.get("usuario_id") == usuario_id(),
        }
        for resena in calificaciones_ruta
    ]
    resenas.sort(key=lambda resena: resena["creada_en"] or "", reverse=True)
    return jsonify(
        resenas=resenas,
        puede_resenar=propia_o_publica(doc),
        **resumen_calificaciones(calificaciones_ruta),
    )


@rutas.get("/<ruta_id>/resenas")
def listar_resenas(ruta_id):
    doc = buscar(ruta_id, gestion=True)
    if doc is None:
        return error("No se encontró la ruta.", 404)
    return respuesta_resenas(doc)


@rutas.put("/<ruta_id>/resenas")
def guardar_resena(ruta_id):
    body = json_fields()
    puntuacion = body.get("puntuacion")
    if type(puntuacion) is not int or not 1 <= puntuacion <= 5:
        return error("Selecciona una calificación entera del 1 al 5.")
    comentario = body.get("comentario")
    if comentario is not None and (not isinstance(comentario, str) or len(comentario) > 1000):
        return error("La opinión debe tener un máximo de 1000 caracteres.")
    if not ObjectId.is_valid(ruta_id):
        return error("No se encontró la ruta.", 404)

    resena = {
        "usuario_id": usuario_id(),
        "puntuacion": puntuacion,
        "comentario": (comentario or "").strip() or None,
        "creada_en": datetime.now(timezone.utc),
    }
    # Se reemplaza la reseña de la cuenta en una sola escritura, incluso con solicitudes simultáneas.
    otras_resenas = {
        "$filter": {
            "input": {"$ifNull": ["$calificaciones", []]},
            "as": "resena",
            "cond": {"$ne": ["$$resena.usuario_id", usuario_id()]},
        }
    }
    doc = mongo().rutas.find_one_and_update(
        {"_id": ObjectId(ruta_id), **visibles()},
        [{"$set": {"calificaciones": {"$concatArrays": [otras_resenas, {"$literal": [resena]}]}}}],
        return_document=ReturnDocument.AFTER,
    )
    if doc is None:
        return error("No se encontró la ruta.", 404)
    return respuesta_resenas(doc)


@rutas.put("/<ruta_id>/favorita")
def guardar_favorita(ruta_id):
    doc = buscar(ruta_id)
    if doc is None:
        return error("No se encontró la ruta.", 404)
    db = mongo()
    clave = clave_favorita(doc["_id"])
    try:
        db.rutas_favoritas.update_one(
            clave, {"$setOnInsert": {"guardada_en": datetime.now(timezone.utc)}}, upsert=True
        )
    except DuplicateKeyError:
        # El índice único protege contra dos solicitudes simultáneas.
        if db.rutas_favoritas.find_one(clave) is None:
            raise
    if db.rutas.find_one({"_id": doc["_id"]}) is None:
        db.rutas_favoritas.delete_one(clave)
        return error("No se encontró la ruta.", 404)
    return current_app.response_class(status=204)


@rutas.delete("/<ruta_id>/favorita")
def quitar_favorita(ruta_id):
    if not ObjectId.is_valid(ruta_id):
        return error("No se encontró la ruta.", 404)
    mongo().rutas_favoritas.delete_one(clave_favorita(ObjectId(ruta_id)))
    return current_app.response_class(status=204)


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
    doc, fallo = ruta_editable(ruta_id)
    if fallo:
        return fallo
    datos, errores = leer(json_fields(), completo=False)
    if errores:
        return error(" ".join(errores))
    if not datos:
        return error("No se envió ningún campo para modificar.")
    actualizada = mongo().rutas.find_one_and_update(
        {"_id": doc["_id"], "creada_por": doc["creada_por"]},
        {"$set": datos},
        return_document=ReturnDocument.AFTER,
    )
    if actualizada is None:
        return error("No se encontró la ruta.", 404)
    favorita = mongo().rutas_favoritas.find_one(clave_favorita(actualizada["_id"])) is not None
    return jsonify(ruta=serializar(actualizada, favorita))


@rutas.delete("/<ruta_id>")
def borrar(ruta_id):
    doc, fallo = ruta_editable(ruta_id)
    if fallo:
        return fallo
    db = mongo()
    # Los recorridos se conservan sin ruta y las notificaciones pasan a ser avisos de sistema.
    db.recorridos.update_many({"ruta_id": doc["_id"]}, {"$set": {"ruta_id": None}})
    db.notificaciones.update_many(
        {"tipo": "ruta", "referencia_mongo_id": doc["_id"]},
        {"$set": {"tipo": "sistema", "referencia_mongo_id": None}},
    )
    borrada = db.rutas.delete_one({"_id": doc["_id"], "creada_por": doc["creada_por"]})
    db.rutas_favoritas.delete_many({"ruta_id": doc["_id"]})
    if borrada.deleted_count == 0:
        return error("No se encontró la ruta.", 404)
    return current_app.response_class(status=204)


@rutas.errorhandler(PyMongoError)
def mongo_no_disponible(excepcion):
    current_app.logger.exception("Error de MongoDB en /api/rutas")
    return error("No se pudo acceder a MongoDB. Intenta de nuevo en unos minutos.", 503)
