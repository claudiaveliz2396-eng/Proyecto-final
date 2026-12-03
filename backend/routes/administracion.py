from flask import Blueprint, abort, current_app, g, jsonify, redirect, render_template, request, url_for

from ..auth import current_user, require_user
from ..db import postgres


administracion = Blueprint("administracion", __name__)


@administracion.get("/administracion")
def mostrar():
    usuario = current_user()
    if not usuario:
        return redirect(url_for("login_page"))
    if "administrador" not in usuario["roles"]:
        abort(403, description="Esta sección es para administradores.")

    connection = postgres()
    cuentas = connection.execute(
        """
        select u.usuario_id, u.nombre, u.correo, u.alias, u.activo,
               array(
                   select r.nombre from public.usuario_rol ur join public.rol r using (rol_id)
                   where ur.usuario_id = u.usuario_id order by r.nombre
               ) as roles,
               plan.nombre as plan, plan.estado as estado_plan, plan.fecha_fin
        from public.usuario u
        left join lateral (
            select p.nombre, s.fecha_fin,
                   case when s.estado in ('activa', 'pendiente') and s.fecha_fin < current_date
                        then 'vencida' else s.estado end as estado
            from public.suscripcion s join public.plan_suscripcion p using (plan_id)
            where s.usuario_id = u.usuario_id
            order by (s.estado in ('activa', 'pendiente') and s.fecha_fin >= current_date) desc,
                     s.suscripcion_id desc
            limit 1
        ) plan on true
        order by u.activo desc, u.usuario_id
        """
    ).fetchall()
    acciones = connection.execute(
        """
        select a.entidad_afectada, a.entidad_id, a.realizado_en, u.alias
        from public.acciones_administrador a
        join public.usuario u on u.usuario_id = a.realizado_por
        order by a.realizado_en desc nulls last, a.accion_id desc
        limit 25
        """
    ).fetchall()
    return render_template(
        "administracion.html",
        cuentas=cuentas,
        acciones=acciones,
        role_guardado=request.args.get("guardado") == "rol",
    )


@administracion.post("/api/administracion/usuarios/<int:usuario_id>/administrador")
@require_user
def otorgar_administrador(usuario_id):
    if "administrador" not in g.usuario["roles"]:
        return jsonify(error="Esta operación requiere el rol de administrador."), 403

    actor_id = g.usuario["usuario_id"]
    connection = postgres()
    with connection.transaction():
        # Usa el mismo bloqueo del rol que la baja de cuenta.
        role = connection.execute(
            "select rol_id from public.rol where nombre = 'administrador' for update"
        ).fetchone()
        if role is None:
            return jsonify(error="El rol de administrador no está disponible."), 409
        actor = connection.execute(
            """
            select 1 from public.usuario_rol ur join public.usuario u using (usuario_id)
            where ur.rol_id = %s and u.usuario_id = %s and u.activo
            for share of ur, u
            """,
            (role["rol_id"], actor_id),
        ).fetchone()
        if actor is None:
            return jsonify(error="Esta operación requiere el rol de administrador."), 403
        cuenta = connection.execute(
            "select activo from public.usuario where usuario_id = %s for update",
            (usuario_id,),
        ).fetchone()
        if cuenta is None:
            return jsonify(error="La cuenta no existe."), 404
        if not cuenta["activo"]:
            return jsonify(error="La cuenta está desactivada."), 409
        asignacion = connection.execute(
            """
            insert into public.usuario_rol (usuario_id, rol_id, asignado_por)
            values (%s, %s, %s)
            on conflict (usuario_id, rol_id) do nothing
            returning usuario_id
            """,
            (usuario_id, role["rol_id"], actor_id),
        ).fetchone()
        if asignacion:
            connection.execute(
                """insert into public.acciones_administrador
                       (realizado_por, entidad_afectada, entidad_id)
                   values (%s, 'usuario_rol:administrador', %s)""",
                (actor_id, str(usuario_id)),
            )
    return current_app.response_class(status=204)
