-- Vistas de reporte de CiclistApp (PostgreSQL).
-- Ejecutar después del DDL relacional, en la base ciclistapp.

begin;

-- 1. Ingresos por plan: solo suma los pagos con estado 'pagado'.
-- Conserva los planes sin suscripciones y evita contarlas dos veces
-- cuando una misma suscripción tiene varios pagos.
create or replace view public.vw_ingresos_por_plan as
select
    pl.plan_id,
    pl.nombre as plan,
    pl.precio_mensual,
    count(distinct s.suscripcion_id) as total_suscripciones,
    count(distinct s.usuario_id) as usuarios_suscritos,
    count(p.pago_id) filter (where p.estado = 'pagado') as pagos_exitosos,
    coalesce(sum(p.monto) filter (where p.estado = 'pagado'), 0) as ingresos_totales
from public.plan_suscripcion pl
left join public.suscripcion s on s.plan_id = pl.plan_id
left join public.pago p on p.suscripcion_id = s.suscripcion_id
group by pl.plan_id, pl.nombre, pl.precio_mensual;

-- 2. Una fila por suscripción, con el usuario, el plan y la vigencia actual.
create or replace view public.vw_suscripciones_por_usuario as
select
    u.usuario_id,
    u.nombre as usuario,
    u.alias,
    s.suscripcion_id,
    pl.nombre as plan,
    s.estado,
    s.fecha_inicio,
    s.fecha_fin,
    s.renovacion_automatica,
    (s.estado = 'activa' and current_date between s.fecha_inicio and s.fecha_fin) as vigente_hoy
from public.suscripcion s
join public.usuario u on u.usuario_id = s.usuario_id
join public.plan_suscripcion pl on pl.plan_id = s.plan_id;

-- 3. Bicicletas registradas a nombre de cada usuario, incluyendo quienes
-- no tienen ninguna. Esto no mide quién usa una bici en sus recorridos.
create or replace view public.vw_bicicletas_por_usuario as
select
    u.usuario_id,
    u.nombre as usuario,
    u.alias,
    count(b.bicicleta_id) as total_bicicletas,
    count(b.bicicleta_id) filter (where b.activa) as bicicletas_activas,
    count(b.bicicleta_id) filter (where not b.activa) as bicicletas_inactivas,
    max(b.creada_en) as ultimo_registro
from public.usuario u
left join public.bicicleta b on b.usuario_id = u.usuario_id
group by u.usuario_id, u.nombre, u.alias;

commit;

-- Consultas de ejemplo:
-- select * from public.vw_ingresos_por_plan order by ingresos_totales desc;
-- select * from public.vw_suscripciones_por_usuario where vigente_hoy;
-- select * from public.vw_bicicletas_por_usuario order by total_bicicletas desc;
