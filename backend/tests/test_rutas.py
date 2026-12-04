"""Pruebas del CRUD de rutas (backend/routes/rutas.py) con MongoDB simulado en memoria."""
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

from bson import ObjectId
from flask import Flask, g
from pymongo.errors import ServerSelectionTimeoutError

import backend.routes.rutas as modulo
from backend.tests.fake_mongo import FakeDb

YO, OTRA = 7, 9
VALIDA = {
    "nombre": "Americana a Moderna",
    "descripcion": "Paseo tranquilo por Chapultepec",
    "latitud_inicio": 20.6742, "longitud_inicio": -103.3866,
    "latitud_fin": 20.658, "longitud_fin": -103.384,
    "distancia_m": 2500.5, "duracion_estimada_min": 20,
    "dificultad": "facil", "publica": True,
}
AHORA = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)


def punto(lng, lat):
    return {"type": "Point", "coordinates": [lng, lat]}


class PruebaRutas(unittest.TestCase):
    def setUp(self):
        self.db = FakeDb()
        self.usuario = {"usuario_id": YO, "alias": "ana_bici"}

        def sesion():  # sustituye a backend.auth.current_user (que consulta PostgreSQL)
            g.usuario = self.usuario
            return self.usuario

        for destino, nuevo in (("backend.auth.current_user", sesion), ("backend.routes.rutas.mongo", lambda: self.db)):
            parche = mock.patch(destino, nuevo)
            parche.start()
            self.addCleanup(parche.stop)
        app = Flask(__name__)
        app.register_blueprint(modulo.rutas, url_prefix="/api/rutas")
        self.cliente = app.test_client()

    # utilidades
    def sembrar(self, dueno=YO, nombre="Ruta", publica=False, activa=True, dias=0, **extra):
        doc = {
            "creada_por": dueno, "nombre": nombre, "descripcion": None,
            "ubicacion_inicio": punto(-103.38, 20.67), "ubicacion_fin": punto(-103.37, 20.66),
            "distancia_m": 1000, "duracion_estimada_min": None, "dificultad": "media",
            "publica": publica, "activa": activa, "creada_en": AHORA - timedelta(days=dias),
            "tramos_secuencia": [], "puntos_interes_secuencia": [], "calificaciones": [],
        }
        doc.update(extra)
        self.db.rutas.insert_one(doc)
        return str(doc["_id"])

    def guardada(self, ruta_id):
        return self.db.rutas.find_one({"_id": ObjectId(ruta_id)})

    # sesión
    def test_requiere_sesion(self):
        with mock.patch("backend.auth.current_user", lambda: g.__setattr__("usuario", None)):
            self.assertEqual(self.cliente.get("/api/rutas").status_code, 401)
            self.assertEqual(self.cliente.post("/api/rutas", json=VALIDA).status_code, 401)
        self.assertEqual(len(self.db.rutas.docs), 0)

    # alta
    def test_crear_guarda_el_documento_como_pide_el_esquema(self):
        respuesta = self.cliente.post("/api/rutas", json=VALIDA)
        self.assertEqual(respuesta.status_code, 201)
        ruta = respuesta.get_json()["ruta"]
        self.assertTrue(ruta["es_mia"])
        doc = self.guardada(ruta["id"])
        self.assertEqual(doc["creada_por"], YO)
        self.assertEqual(doc["ubicacion_inicio"], punto(-103.3866, 20.6742))  # [longitud, latitud]
        self.assertEqual(doc["ubicacion_fin"], punto(-103.384, 20.658))
        self.assertEqual((doc["activa"], doc["publica"]), (True, True))
        self.assertEqual((doc["tramos_secuencia"], doc["puntos_interes_secuencia"], doc["calificaciones"]), ([], [], []))
        self.assertIsInstance(doc["creada_en"], datetime)

    def test_crear_aplica_valores_por_omision(self):
        minimo = {k: VALIDA[k] for k in ("nombre", "latitud_inicio", "longitud_inicio", "latitud_fin", "longitud_fin", "distancia_m", "dificultad")}
        ruta = self.cliente.post("/api/rutas", json=minimo).get_json()["ruta"]
        doc = self.guardada(ruta["id"])
        self.assertEqual((doc["publica"], doc["activa"], doc["descripcion"], doc["duracion_estimada_min"]), (False, True, None, None))

    def test_crear_ignora_campos_que_no_son_editables(self):
        cuerpo = dict(VALIDA, creada_por=OTRA, calificaciones=[{"usuario_id": 1, "puntuacion": 5}],
                      tramos_secuencia=[{"tramo_id": "x", "orden": 1}], creada_en="2000-01-01")
        ruta = self.cliente.post("/api/rutas", json=cuerpo).get_json()["ruta"]
        doc = self.guardada(ruta["id"])
        self.assertEqual(doc["creada_por"], YO)
        self.assertEqual((doc["calificaciones"], doc["tramos_secuencia"]), ([], []))
        self.assertIsInstance(doc["creada_en"], datetime)

    def test_crear_rechaza_datos_invalidos(self):
        casos = [
            {"nombre": "a"}, {"nombre": "  x "}, {"nombre": 5}, {"nombre": "a" * 121},
            {"descripcion": 123}, {"descripcion": "d" * 1001},
            {"latitud_inicio": 91}, {"longitud_fin": 181}, {"latitud_fin": "20"}, {"latitud_inicio": True},
            {"latitud_inicio": float("nan")},
            {"distancia_m": 0}, {"distancia_m": -1}, {"distancia_m": 0.004}, {"distancia_m": 2_000_000},
            {"distancia_m": "10"}, {"distancia_m": float("inf")},
            {"dificultad": "extrema"}, {"dificultad": None},
            {"duracion_estimada_min": 0}, {"duracion_estimada_min": 1.5}, {"duracion_estimada_min": "10"},
            {"publica": "si"}, {"activa": 1},
        ]
        for cambio in casos:
            with self.subTest(cambio=cambio):
                respuesta = self.cliente.post("/api/rutas", json=dict(VALIDA, **cambio))
                self.assertEqual(respuesta.status_code, 400)
                self.assertIn("error", respuesta.get_json())
        self.assertEqual(len(self.db.rutas.docs), 0)

    def test_crear_pide_los_campos_obligatorios(self):
        respuesta = self.cliente.post("/api/rutas", json={"nombre": "Solo nombre"})
        self.assertEqual(respuesta.status_code, 400)
        self.assertIn("latitud_inicio", respuesta.get_json()["error"])
        self.assertEqual(self.cliente.post("/api/rutas", data="no es json").status_code, 400)

    # lectura
    def test_listar_solo_muestra_lo_que_puede_ver(self):
        propia_privada = self.sembrar(nombre="mía privada", dias=1)
        propia_inactiva = self.sembrar(nombre="mía inactiva", activa=False, dias=2)
        ajena_publica = self.sembrar(dueno=OTRA, nombre="ajena pública", publica=True, dias=0)
        self.sembrar(dueno=OTRA, nombre="ajena privada")
        self.sembrar(dueno=OTRA, nombre="ajena pública inactiva", publica=True, activa=False)
        ids = lambda alcance: [r["id"] for r in self.cliente.get("/api/rutas?alcance=" + alcance).get_json()["rutas"]]
        self.assertEqual(ids("todas"), [ajena_publica, propia_privada, propia_inactiva])  # más reciente primero
        self.assertEqual(ids("mias"), [propia_privada, propia_inactiva])
        self.assertEqual(ids("publicas"), [ajena_publica])
        self.assertEqual([r["id"] for r in self.cliente.get("/api/rutas").get_json()["rutas"]], ids("todas"))

    def test_listar_rechaza_alcance_desconocido(self):
        self.assertEqual(self.cliente.get("/api/rutas?alcance=todo").status_code, 400)

    def test_serializar_entrega_coordenadas_fechas_y_calificacion(self):
        ruta_id = self.sembrar(
            publica=True, calificaciones=[{"usuario_id": 1, "puntuacion": 5}, {"usuario_id": 2, "puntuacion": 4}]
        )
        ruta = self.cliente.get("/api/rutas/" + ruta_id).get_json()["ruta"]
        self.assertEqual((ruta["latitud_inicio"], ruta["longitud_inicio"]), (20.67, -103.38))
        self.assertEqual((ruta["calificacion_promedio"], ruta["num_calificaciones"]), (4.5, 2))
        self.assertEqual(ruta["creada_en"], "2026-12-01T12:00:00+00:00")
        self.assertNotIn("creada_por", ruta)
        self.assertEqual(self.cliente.get("/api/rutas/" + self.sembrar()).get_json()["ruta"]["calificacion_promedio"], None)

    def test_las_fechas_sin_zona_de_pymongo_se_entregan_como_utc(self):
        # PyMongo devuelve datetime sin zona (UTC); sin sufijo, JavaScript las leería como hora local.
        ruta_id = self.sembrar(creada_en=datetime(2026, 12, 1, 12, 0))
        self.assertEqual(self.cliente.get("/api/rutas/" + ruta_id).get_json()["ruta"]["creada_en"], "2026-12-01T12:00:00+00:00")

    def test_ver_respeta_la_visibilidad(self):
        self.assertEqual(self.cliente.get("/api/rutas/" + self.sembrar()).status_code, 200)
        publica_ajena = self.sembrar(dueno=OTRA, publica=True)
        self.assertEqual(self.cliente.get("/api/rutas/" + publica_ajena).get_json()["ruta"]["es_mia"], False)
        for oculta in (self.sembrar(dueno=OTRA), self.sembrar(dueno=OTRA, publica=True, activa=False),
                       "no-es-un-id", "0" * 24, "a" * 12):
            with self.subTest(id=oculta):
                self.assertEqual(self.cliente.get("/api/rutas/" + oculta).status_code, 404)

    # edición
    def test_editar_cambia_solo_lo_enviado(self):
        ruta_id = self.sembrar(publica=True, calificaciones=[{"usuario_id": 1, "puntuacion": 5, "creada_en": AHORA}])
        for metodo in (self.cliente.put, self.cliente.patch):
            respuesta = metodo("/api/rutas/" + ruta_id, json={"nombre": " Nuevo nombre ", "publica": False, "dificultad": "dificil"})
            self.assertEqual(respuesta.status_code, 200)
        doc = self.guardada(ruta_id)
        self.assertEqual((doc["nombre"], doc["publica"], doc["dificultad"]), ("Nuevo nombre", False, "dificil"))
        self.assertEqual((doc["distancia_m"], doc["activa"]), (1000, True))
        self.assertEqual(len(doc["calificaciones"]), 1)  # las calificaciones de otras personas no se tocan

    def test_editar_ubicacion_y_limpiar_opcionales(self):
        ruta_id = self.sembrar(descripcion="vieja", duracion_estimada_min=30)
        cambio = {"latitud_fin": 20.5, "longitud_fin": -103.5, "descripcion": "", "duracion_estimada_min": None, "distancia_m": 99.999}
        self.assertEqual(self.cliente.put("/api/rutas/" + ruta_id, json=cambio).status_code, 200)
        doc = self.guardada(ruta_id)
        self.assertEqual(doc["ubicacion_fin"], punto(-103.5, 20.5))
        self.assertEqual((doc["descripcion"], doc["duracion_estimada_min"], doc["distancia_m"]), (None, None, 100.0))

    def test_editar_no_permite_cambiar_el_dueno_ni_el_resto_del_documento(self):
        ruta_id = self.sembrar()
        self.cliente.put("/api/rutas/" + ruta_id, json={"nombre": "Ok", "creada_por": OTRA, "calificaciones": [], "_id": "x"})
        doc = self.guardada(ruta_id)
        self.assertEqual((doc["creada_por"], doc["nombre"]), (YO, "Ok"))

    def test_editar_valida_antes_de_guardar(self):
        ruta_id = self.sembrar(nombre="Original")
        for cambio in ({}, {"latitud_inicio": 20.1}, {"longitud_fin": 10}, {"nombre": "x"}, {"dificultad": "?"}, {"desconocido": 1}):
            with self.subTest(cambio=cambio):
                self.assertEqual(self.cliente.put("/api/rutas/" + ruta_id, json=cambio).status_code, 400)
        self.assertEqual(self.guardada(ruta_id)["nombre"], "Original")

    def test_editar_ruta_ajena(self):
        publica = self.sembrar(dueno=OTRA, nombre="Ajena", publica=True)
        privada = self.sembrar(dueno=OTRA, nombre="Secreta")
        self.assertEqual(self.cliente.put("/api/rutas/" + publica, json={"nombre": "Mía ahora"}).status_code, 403)
        self.assertEqual(self.cliente.put("/api/rutas/" + privada, json={"nombre": "Mía ahora"}).status_code, 404)
        self.assertEqual(self.cliente.put("/api/rutas/xyz", json={"nombre": "Mía ahora"}).status_code, 404)
        self.assertEqual((self.guardada(publica)["nombre"], self.guardada(privada)["nombre"]), ("Ajena", "Secreta"))

    # borrado
    def test_administrador_puede_gestionar_ruta_ajena_privada(self):
        ajena = self.sembrar(dueno=OTRA, activa=False)
        url = f"/api/rutas/{ajena}"

        self.assertEqual(self.cliente.get(url).status_code, 404)
        self.usuario["roles"] = ["administrador"]
        ruta, = self.cliente.get("/api/rutas").get_json()["rutas"]
        self.assertEqual(ruta["id"], ajena)
        self.assertFalse(ruta["es_mia"])
        self.assertFalse(ruta["puede_favorita"])
        self.assertTrue(ruta["puede_editar"])
        self.assertEqual(self.cliente.get("/api/rutas?alcance=mias").get_json()["rutas"], [])
        self.assertEqual(self.cliente.put(url + "/favorita").status_code, 404)

        self.assertEqual(self.cliente.put(url, json={"nombre": "Revisada"}).status_code, 200)
        self.assertEqual(self.guardada(ajena)["nombre"], "Revisada")
        self.assertEqual(self.guardada(ajena)["creada_por"], OTRA)
        self.assertEqual(self.cliente.delete(url).status_code, 204)
        self.assertIsNone(self.guardada(ajena))

    def test_favorita_es_personal_y_se_puede_guardar_y_quitar_mas_de_una_vez(self):
        compartida = self.sembrar(dueno=OTRA, publica=True)
        url = f"/api/rutas/{compartida}/favorita"
        listado = "/api/rutas?alcance=favoritas"

        for _ in range(2):
            self.assertEqual(self.cliente.put(url, json={"usuario_id": OTRA}).status_code, 204)
        self.assertEqual(len(self.db.rutas_favoritas.docs), 1)
        guardada = self.db.rutas_favoritas.docs[0]
        self.assertEqual(guardada["usuario_id"], YO)
        self.assertIsInstance(guardada["guardada_en"], datetime)
        favorita, = self.cliente.get(listado).get_json()["rutas"]
        self.assertEqual(favorita["id"], compartida)
        self.assertTrue(favorita["es_favorita"])

        self.usuario = {"usuario_id": OTRA}
        self.assertEqual(self.cliente.get(listado).get_json()["rutas"], [])
        self.assertEqual(self.cliente.delete(url).status_code, 204)
        self.usuario = {"usuario_id": YO}
        self.assertTrue(self.cliente.get(f"/api/rutas/{compartida}").get_json()["ruta"]["es_favorita"])

        for _ in range(2):
            self.assertEqual(self.cliente.delete(url).status_code, 204)
        self.assertEqual(self.cliente.get(listado).get_json()["rutas"], [])
        self.assertIsNotNone(self.guardada(compartida))

    def test_favoritas_respeta_visibilidad(self):
        privada = self.sembrar(dueno=OTRA)
        self.assertEqual(self.cliente.put(f"/api/rutas/{privada}/favorita").status_code, 404)
        self.db.rutas_favoritas.insert_one({"usuario_id": YO, "ruta_id": ObjectId(privada)})
        self.assertEqual(self.cliente.get("/api/rutas?alcance=favoritas").get_json()["rutas"], [])

    def test_borrar_quita_la_ruta_y_limpia_referencias(self):
        ruta_id, otra_id = self.sembrar(publica=True), self.sembrar(publica=True)
        oid, otro = ObjectId(ruta_id), ObjectId(otra_id)
        self.db.rutas_favoritas.insert_one({"usuario_id": 1, "ruta_id": oid})
        self.db.rutas_favoritas.insert_one({"usuario_id": 2, "ruta_id": oid})
        self.db.rutas_favoritas.insert_one({"usuario_id": 1, "ruta_id": otro})
        self.db.recorridos.insert_one({"usuario_id": 2, "ruta_id": oid, "estado": "completado"})
        self.db.recorridos.insert_one({"usuario_id": 2, "ruta_id": otro, "estado": "completado"})
        self.db.notificaciones.insert_one({"usuario_id": 2, "tipo": "ruta", "referencia_mongo_id": oid})
        self.db.notificaciones.insert_one({"usuario_id": 2, "tipo": "incidencia", "referencia_mongo_id": oid})

        respuesta = self.cliente.delete("/api/rutas/" + ruta_id)
        self.assertEqual(respuesta.status_code, 204)
        self.assertIsNone(self.guardada(ruta_id))
        self.assertIsNotNone(self.guardada(otra_id))
        self.assertEqual([f["ruta_id"] for f in self.db.rutas_favoritas.docs], [otro])
        self.assertEqual(sorted(str(r["ruta_id"]) for r in self.db.recorridos.docs if r["ruta_id"]), [otra_id])
        self.assertEqual(len(self.db.recorridos.docs), 2)  # los recorridos se conservan
        self.assertEqual([n["referencia_mongo_id"] for n in self.db.notificaciones.docs], [None, oid])
        self.assertEqual([n["tipo"] for n in self.db.notificaciones.docs], ["sistema", "incidencia"])
        self.assertEqual(self.cliente.get("/api/rutas/" + ruta_id).status_code, 404)

    def test_borrar_ruta_ajena_o_inexistente(self):
        publica = self.sembrar(dueno=OTRA, publica=True)
        privada = self.sembrar(dueno=OTRA)
        self.db.rutas_favoritas.insert_one({"usuario_id": 1, "ruta_id": ObjectId(publica)})
        self.assertEqual(self.cliente.delete("/api/rutas/" + publica).status_code, 403)
        self.assertEqual(self.cliente.delete("/api/rutas/" + privada).status_code, 404)
        self.assertEqual(self.cliente.delete("/api/rutas/" + "0" * 24).status_code, 404)
        self.assertEqual(len(self.db.rutas.docs), 2)
        self.assertEqual(len(self.db.rutas_favoritas.docs), 1)  # sin tocar nada si no es suya

    # errores de infraestructura
    def test_mongo_caido_responde_503(self):
        class Roto:
            def __getattr__(self, _nombre):
                raise ServerSelectionTimeoutError("sin servidor")

        with mock.patch("backend.routes.rutas.mongo", lambda: Roto()), self.assertLogs(level="ERROR"):
            for respuesta in (self.cliente.get("/api/rutas"), self.cliente.post("/api/rutas", json=VALIDA)):
                self.assertEqual(respuesta.status_code, 503)
                self.assertIn("MongoDB", respuesta.get_json()["error"])


if __name__ == "__main__":
    unittest.main()
