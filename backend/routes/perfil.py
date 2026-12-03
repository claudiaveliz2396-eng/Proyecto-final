import re
from datetime import date, timedelta

import bcrypt
from flask import Blueprint, current_app, g, jsonify, redirect, render_template, request, url_for
from psycopg.errors import UniqueViolation

from ..auth import (
    cookie_name, cookie_options, current_user, field, json_fields, limiter, password_bytes,
    require_user, valid_email,
)
from ..db import postgres


perfil = Blueprint("perfil", __name__)


@perfil.get("/perfil")
def mostrar():
    usuario = current_user()
    if not usuario:
        return redirect(url_for("login_page"))
    connection = postgres()
    hoy = connection.execute("select current_date as hoy").fetchone()["hoy"]
    planes = connection.execute(
        """select plan_id, nombre, duracion_dias from public.plan_suscripcion
           where activo order by duracion_dias, nombre"""
    ).fetchall()
    suscripcion = connection.execute(
        """
        select s.plan_id, p.nombre, s.fecha_inicio, s.fecha_fin,
               case when s.estado in ('activa', 'pendiente') and s.fecha_fin < %s
                    then 'vencida' else s.estado end as estado
        from public.suscripcion s join public.plan_suscripcion p using (plan_id)
        where s.usuario_id = %s
        order by (s.estado in ('activa', 'pendiente') and s.fecha_fin >= %s) desc,
                 s.suscripcion_id desc
        limit 1
        """,
        (hoy, usuario["usuario_id"], hoy),
    ).fetchone()
    avisos = {
        "perfil": "Guardaste tus cambios.",
        "plan": "Guardaste la vigencia de tu plan.",
        "baja-plan": "Quitaste el plan de tu seguimiento en CiclistApp.",
    }
    return render_template(
        "perfil.html",
        usuario=usuario,
        planes=planes,
        suscripcion=suscripcion,
        hoy=hoy,
        aviso=avisos.get(request.args.get("guardado", ""), ""),
    )


@perfil.put("/api/perfil")
@require_user
def actualizar():
    body = json_fields()
    nombre = field(body, "nombre").strip()
    correo = field(body, "correo").strip().lower()
    alias = field(body, "alias").strip().lower()
    if (
        not 1 <= len(nombre) <= 120
        or not valid_email(correo)
        or not re.fullmatch(r"[a-z0-9_]{3,60}", alias)
        or any("\x00" in value for value in (nombre, correo))
    ):
        return jsonify(error="Revisa el nombre, el correo y el alias."), 400
    try:
        usuario = postgres().execute(
            """update public.usuario set nombre = %s, correo = %s, alias = %s
               where usuario_id = %s and activo returning usuario_id, nombre, correo, alias""",
            (nombre, correo, alias, g.usuario["usuario_id"]),
        ).fetchone()
    except UniqueViolation:
        return jsonify(error="Ese correo o alias ya está en uso."), 409
    if not usuario:
        return jsonify(error="La cuenta ya está desactivada."), 401
    return jsonify(usuario=usuario)


@perfil.delete("/api/perfil")
@require_user
@limiter.limit("8 per 15 minutes")
def dar_de_baja():
    password = password_bytes(json_fields())
    if not 1 <= len(password) <= 72:
        return jsonify(error="Escribe tu contraseña para confirmar la baja."), 400
    usuario_id = g.usuario["usuario_id"]
    connection = postgres()
    with connection.transaction():
        # Serializa las bajas para conservar al administrador activo cuando queda uno solo.
        connection.execute("select rol_id from public.rol where nombre = 'administrador' for update")
        usuario = connection.execute(
            "select password_hash from public.usuario where usuario_id = %s and activo for update",
            (usuario_id,),
        ).fetchone()
        if not usuario:
            return jsonify(error="La cuenta ya está desactivada."), 401
        try:
            valid = bcrypt.checkpw(password, usuario["password_hash"].encode("ascii"))
        except (ValueError, UnicodeError):
            valid = False
        if not valid:
            return jsonify(error="La contraseña es incorrecta."), 403
        administradores = connection.execute(
            """
            select u.usuario_id from public.usuario_rol ur
            join public.rol r using (rol_id) join public.usuario u using (usuario_id)
            where r.nombre = 'administrador' and u.activo
            limit 2
            """
        ).fetchall()
        if administradores == [{"usuario_id": usuario_id}]:
            return jsonify(error="La cuenta es la única administradora activa."), 409
        connection.execute("update public.usuario set activo = false where usuario_id = %s", (usuario_id,))
        connection.execute(
            """update public.sesion_usuario set revocada_en = current_timestamp
               where usuario_id = %s and revocada_en is null""",
            (usuario_id,),
        )
    response = current_app.response_class(status=204)
    response.delete_cookie(cookie_name(), **cookie_options())
    return response


def bloquear_cuenta(connection, usuario_id):
    return connection.execute(
        "select current_date as hoy from public.usuario where usuario_id = %s and activo for update",
        (usuario_id,),
    ).fetchone()


def quitar_plan_vigente(connection, usuario_id):
    connection.execute(
        """update public.suscripcion set estado = 'cancelada', renovacion_automatica = false
           where usuario_id = %s and estado in ('activa', 'pendiente') and fecha_fin >= current_date""",
        (usuario_id,),
    )


@perfil.put("/api/perfil/suscripcion")
@require_user
def guardar_suscripcion():
    body = json_fields()
    plan_id = body.get("plan_id")
    try:
        inicio = date.fromisoformat(field(body, "fecha_inicio"))
    except ValueError:
        return jsonify(error="Escribe una fecha de inicio válida."), 400
    if type(plan_id) is not int or not 1 <= plan_id <= 2147483647:
        return jsonify(error="Selecciona un plan disponible."), 400
    usuario_id = g.usuario["usuario_id"]
    connection = postgres()
    with connection.transaction():
        cuenta = bloquear_cuenta(connection, usuario_id)
        if not cuenta:
            return jsonify(error="La cuenta ya está desactivada."), 401
        plan = connection.execute(
            "select duracion_dias from public.plan_suscripcion where plan_id = %s and activo for share",
            (plan_id,),
        ).fetchone()
        if not plan:
            return jsonify(error="Selecciona un plan disponible."), 400
        if inicio > cuenta["hoy"]:
            return jsonify(error="La fecha de inicio debe ser hoy o anterior."), 400
        try:
            fin = inicio + timedelta(days=plan["duracion_dias"] - 1)
        except OverflowError:
            return jsonify(error="La vigencia del plan está fuera del rango admitido."), 400
        if fin < cuenta["hoy"]:
            return jsonify(error="Ese plan ya habría vencido con la fecha que elegiste."), 400
        existente = connection.execute(
            """select suscripcion_id from public.suscripcion
               where usuario_id = %s and plan_id = %s and fecha_inicio = %s
                 and fecha_fin = %s and estado = 'activa'
               limit 1""",
            (usuario_id, plan_id, inicio, fin),
        ).fetchone()
        if existente is None:
            quitar_plan_vigente(connection, usuario_id)
            connection.execute(
                """insert into public.suscripcion
                       (usuario_id, plan_id, fecha_inicio, fecha_fin, estado, renovacion_automatica)
                   values (%s, %s, %s, %s, 'activa', false)""",
                (usuario_id, plan_id, inicio, fin),
            )
    return "", 204


@perfil.delete("/api/perfil/suscripcion")
@require_user
def quitar_suscripcion():
    usuario_id = g.usuario["usuario_id"]
    connection = postgres()
    with connection.transaction():
        if not bloquear_cuenta(connection, usuario_id):
            return jsonify(error="La cuenta ya está desactivada."), 401
        quitar_plan_vigente(connection, usuario_id)
    return "", 204
