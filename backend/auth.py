import re
import secrets
from functools import wraps
from hashlib import sha256

import bcrypt
from flask import Blueprint, current_app, g, jsonify, request
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

from .db import postgres

auth = Blueprint("auth", __name__)
limiter = Limiter(get_remote_address, storage_uri="memory://")
session_seconds = 8 * 60 * 60


def cookie_name():
    return "__Host-ciclistapp" if current_app.config["SESSION_COOKIE_SECURE"] else "ciclistapp"


def cookie_options():
    return {"httponly": True, "secure": current_app.config["SESSION_COOKIE_SECURE"],
            "samesite": "Lax", "path": "/"}


def token_hash():
    token = request.cookies.get(cookie_name(), "")
    return sha256(token.encode("ascii")).hexdigest() if re.fullmatch("[a-f0-9]{64}", token) else None


def current_user():
    """Solo expone datos públicos de la cuenta, nunca el hash de contraseña."""
    if "usuario" not in g:
        token = token_hash()
        g.usuario = None
        if token:
            g.usuario = postgres().execute(
                """
                select u.usuario_id, u.correo, u.nombre, u.alias,
                       array(
                           select r.nombre
                           from public.usuario_rol ur
                           join public.rol r using (rol_id)
                           where ur.usuario_id = u.usuario_id
                           order by r.nombre
                       ) as roles
                from public.sesion_usuario s join public.usuario u using (usuario_id)
                where s.refresh_token_hash = %s and s.revocada_en is null
                  and s.expira_en > current_timestamp and u.activo
                """,
                (token,),
            ).fetchone()
    return g.usuario


def require_session():
    if not current_user():
        return jsonify(error="Inicia sesión para continuar."), 401
    return None


def require_user(view):
    @wraps(view)
    def protected(*args, **kwargs):
        error = require_session()
        if error is not None:
            return error
        return view(*args, **kwargs)

    return protected


def revoke(connection):
    old_hash = token_hash()
    if old_hash:
        connection.execute(
            """update public.sesion_usuario set revocada_en = current_timestamp
               where refresh_token_hash = %s and revocada_en is null""",
            (old_hash,),
        )


def json_fields():
    body = request.get_json(silent=True)
    return body if isinstance(body, dict) else {}


def field(body, name):
    value = body.get(name)
    return value if isinstance(value, str) else ""


def valid_email(correo):
    return len(correo) <= 255 and bool(re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", correo))


def password_bytes(body):
    try:
        return field(body, "password").encode("utf-8")
    except UnicodeEncodeError:
        return b""


@auth.post("/registro")
@limiter.limit("25 per 15 minutes")
def register():
    body = json_fields()
    correo = field(body, "correo").strip().lower()
    nombre = field(body, "nombre").strip()
    alias = field(body, "alias").strip().lower()
    password = password_bytes(body)
    if (
        not valid_email(correo)
        or not 1 <= len(nombre) <= 120
        or not re.fullmatch("[a-z0-9_]{3,60}", alias)
        or len(field(body, "password")) < 12
        or not 1 <= len(password) <= 72
        or any("\x00" in v for v in (correo, nombre))
    ):
        return jsonify(error="Revisa el correo, el nombre, el alias (3–60 letras sin acento, números o _) y la contraseña (mínimo 12 caracteres, máximo 72 bytes)."), 400
    digest = bcrypt.hashpw(password, bcrypt.gensalt(rounds=12)).decode("ascii")
    connection = postgres()
    with connection.transaction():
        role = connection.execute(
            "select rol_id from public.rol where nombre = 'ciclista' for key share",
        ).fetchone()
        if not role:
            return jsonify(error="El registro no está disponible. Falta configurar los roles."), 503
        user = connection.execute(
            """insert into public.usuario (correo, password_hash, nombre, alias)
               values (%s, %s, %s, %s) on conflict do nothing returning usuario_id, correo, nombre, alias""",
            (correo, digest, nombre, alias),
        ).fetchone()
        if not user:
            return jsonify(error="No se pudo registrar con ese correo o alias."), 409
        connection.execute(
            "insert into public.usuario_rol (usuario_id, rol_id) values (%s, %s)",
            (user["usuario_id"], role["rol_id"]),
        )
    return jsonify(usuario=user), 201


@auth.post("/login")
@limiter.limit("25 per 15 minutes")
def login():
    body = json_fields()
    correo = field(body, "correo").strip().lower()
    password = password_bytes(body)
    if not valid_email(correo) or "\x00" in correo or not 1 <= len(password) <= 72:
        return jsonify(error="Revisa el correo y la contraseña."), 400
    connection = postgres()
    user = connection.execute(
        """select usuario_id, correo, nombre, alias, password_hash from public.usuario
           where correo = %s and activo""",
        (correo,),
    ).fetchone()
    digest = user.pop("password_hash") if user else current_app.config["DUMMY_BCRYPT_HASH"]
    try:
        valid = bcrypt.checkpw(password, digest.encode("ascii"))
    except ValueError:
        valid = False
    if not user or not valid:
        return jsonify(error="Correo o contraseña incorrectos."), 401

    token = secrets.token_hex(32)
    with connection.transaction():
        revoke(connection)
        connection.execute(
            """insert into public.sesion_usuario (usuario_id, refresh_token_hash, expira_en)
               values (%s, %s, current_timestamp + %s * interval '1 second')""",
            (user["usuario_id"], sha256(token.encode("ascii")).hexdigest(), session_seconds),
        )
    response = jsonify(usuario=user)
    response.set_cookie(cookie_name(), token, max_age=session_seconds, **cookie_options())
    return response


@auth.get("/me")
@require_user
def me():
    return jsonify(usuario=g.usuario)


@auth.post("/logout")
def logout():
    if token_hash():
        revoke(postgres())
    response = current_app.response_class(status=204)
    response.delete_cookie(cookie_name(), **cookie_options())
    return response
