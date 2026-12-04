import os
import secrets
from pathlib import Path

import bcrypt
from dotenv import load_dotenv
from flask import Flask, jsonify, redirect, render_template, request, url_for

from .auth import auth, current_user, limiter, require_user
from .db import init_db
from .routes.administracion import administracion
from .routes.bicicletas import bicicletas
from .routes.perfil import perfil
from .routes.rutas import rutas

root = Path(__file__).resolve().parents[1]


def create_app(config=None):
    load_dotenv(root / ".env")
    app = Flask(
        __name__,
        template_folder=str(root / "frontend"),
        static_folder=str(root / "frontend" / "assets"),
        static_url_path="/assets",
    )
    app.config.from_mapping(
        PG_OPTIONS={
            "host": os.getenv("PGHOST", "127.0.0.1"),
            "port": os.getenv("PGPORT", "5432"),
            "user": os.getenv("PGUSER", "postgres"),
            "dbname": os.getenv("PGDATABASE", "ciclistapp"),
            "connect_timeout": 3,
        },
        MONGO_URI=os.getenv("MONGO_URI", "mongodb://127.0.0.1:27017"),
        MONGO_DB=os.getenv("MONGO_DB", "ciclistapp"),
        SESSION_COOKIE_SECURE=os.getenv("COOKIE_SECURE", "0") == "1",
        MAX_CONTENT_LENGTH=16 * 1024,
        DUMMY_BCRYPT_HASH=bcrypt.hashpw(secrets.token_hex(24).encode(), bcrypt.gensalt(12)).decode(),
    )
    if config:
        app.config.update(config)
    init_db(app)

    @app.before_request
    def protect_api_writes():
        # Las peticiones del frontend agregan este encabezado. No habilitamos CORS.
        if request.path.startswith("/api/") and request.method not in {"GET", "HEAD", "OPTIONS"}:
            if request.headers.get("X-CiclistApp") != "1" or request.headers.get("Sec-Fetch-Site") == "cross-site":
                return jsonify(error="Solicitud no autorizada."), 403

    limiter.init_app(app)
    app.register_blueprint(auth, url_prefix="/api/auth")
    app.register_blueprint(administracion)
    app.register_blueprint(perfil)

    @require_user
    def pending():
        return jsonify(error="Este módulo aún no tiene CRUD."), 501

    for path, module in [("/api/bicicletas", bicicletas), ("/api/rutas", rutas)]:
        app.register_blueprint(module, url_prefix=path)

    # Un CRUD pendiente responde sin reservar las rutas de los compañeros.
    @app.errorhandler(404)
    @app.errorhandler(405)
    def missing(error):
        if request.url_rule is None and any(
            request.path == path or request.path.startswith(path + "/")
            for path in ("/api/bicicletas",)
        ):
            return pending()
        if request.path.startswith("/api/"):
            return jsonify(error="Ruta o método no disponible."), error.code
        return error

    @app.get("/")
    def index():
        return redirect(url_for("login_page"))

    @app.get("/login")
    def login_page():
        return render_template("login.html")

    @app.get("/registro")
    def register_page():
        return render_template("registro.html")

    @app.get("/panel")
    def panel_page():
        usuario = current_user()
        if not usuario:
            return redirect(url_for("login_page"))
        return render_template("panel.html", usuario=usuario)

    @app.get("/bicicletas")
    def bicicletas_page():
        usuario = current_user()
        if not usuario:
            return redirect(url_for("login_page"))
        return render_template("bicicletas.html", usuario=usuario)

    @app.get("/rutas")
    def rutas_page():
        usuario = current_user()
        if not usuario:
            return redirect(url_for("login_page"))
        return render_template("rutas.html")

    @app.after_request
    def headers(response):
        if request.path.startswith("/api/") or request.path in {"/panel", "/perfil", "/bicicletas", "/administracion", "/rutas"}:
            response.headers["Cache-Control"] = "no-store"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; object-src 'none'; frame-ancestors 'none'; "
            "base-uri 'self'; form-action 'self'"
        )
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    @app.errorhandler(413)
    def too_large(_error):
        return jsonify(error="El cuerpo de la solicitud es demasiado grande."), 413

    @app.errorhandler(429)
    def too_many(_error):
        return jsonify(error="Demasiados intentos. Intenta de nuevo en unos minutos."), 429

    @app.errorhandler(500)
    def internal_error(_error):
        return jsonify(error="No se pudo completar la operación."), 500

    return app
