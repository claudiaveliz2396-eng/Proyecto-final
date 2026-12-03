-- =====================================================
-- 03 · suscripcion, metodo_pago, pago
-- Historias que cubren los estados de los CHECK:
--   ana    : Plus (vencida) -> Pro (activa); un pago con método de pago eliminado (NULL)
--   luis   : Plus vencida y renovación 'pendiente' con pago 'rechazado'
--   sofia  : Plus 'cancelada' con pago 'reembolsado'
--   carlos : plan gratuito vencido (usuario inactivo)
-- pago.usuario_id lo asigna el trigger asignar_usuario_del_pago a partir de la
-- suscripción; las FK compuestas validan que suscripción y método sean del mismo usuario.
-- =====================================================

insert into suscripcion (usuario_id, plan_id, fecha_inicio, fecha_fin, estado, renovacion_automatica)
select u.usuario_id, p.plan_id, v.fecha_inicio, v.fecha_fin, v.estado, v.renovacion
from (values
    ('ana.ramirez@seed.ciclistapp.test',    'Ciclista Plus', date '2026-10-10', date '2026-11-09', 'vencida',   false),
    ('ana.ramirez@seed.ciclistapp.test',    'Ciclista Pro',  date '2026-11-10', date '2026-12-10', 'activa',    true),
    ('luis.hernandez@seed.ciclistapp.test', 'Ciclista Plus', date '2026-10-20', date '2026-11-19', 'vencida',   true),
    ('luis.hernandez@seed.ciclistapp.test', 'Ciclista Plus', date '2026-11-20', date '2026-12-19', 'pendiente', true),
    ('sofia.torres@seed.ciclistapp.test',   'Ciclista Plus', date '2026-09-01', date '2026-10-01', 'cancelada', false),
    ('carlos.mendoza@seed.ciclistapp.test', 'Gratuito',      date '2026-02-18', date '2026-03-20', 'vencida',   false)
) as v(correo, plan, fecha_inicio, fecha_fin, estado, renovacion)
join usuario u         on u.correo = v.correo
join plan_suscripcion p on p.nombre = v.plan
where not exists (
    select 1 from suscripcion s
    where s.usuario_id = u.usuario_id and s.plan_id = p.plan_id and s.fecha_inicio = v.fecha_inicio
);

-- Los tokens son marcadores ficticios; ultimos_cuatro es solo un dato de visualización.
insert into metodo_pago
    (usuario_id, tipo, proveedor, ultimos_cuatro, token_pago, predeterminado, activo, creado_en)
select u.usuario_id, v.tipo, v.proveedor, v.ultimos_cuatro, v.token, v.predeterminado, v.activo, v.creado_en
from (values
    ('ana.ramirez@seed.ciclistapp.test',    'tarjeta',      'Visa',         '4242',           'tok_seed_ana_visa',        true,  true, timestamp '2026-10-10 09:55'),
    ('ana.ramirez@seed.ciclistapp.test',    'paypal',       'PayPal',       null::varchar,    'tok_seed_ana_paypal',      false, true, timestamp '2026-11-02 20:10'),
    ('luis.hernandez@seed.ciclistapp.test', 'tarjeta',      'Mastercard',   '4444',           'tok_seed_luis_mastercard', true,  true, timestamp '2026-10-20 18:25'),
    ('sofia.torres@seed.ciclistapp.test',   'mercado_pago', 'Mercado Pago', null::varchar,    'tok_seed_sofia_mp',        true,  true, timestamp '2026-09-01 11:50')
) as v(correo, tipo, proveedor, ultimos_cuatro, token, predeterminado, activo, creado_en)
join usuario u on u.correo = v.correo
on conflict (token_pago) do nothing;

-- Un pago se ubica por (usuario, plan, fecha_inicio) de su suscripción.
-- La referencia es única, lo que hace el seed repetible.
insert into pago (suscripcion_id, metodo_pago_id, monto, fecha_pago, estado, referencia)
select s.suscripcion_id, m.metodo_pago_id, v.monto, v.fecha_pago, v.estado, v.referencia
from (values
    ('SEED-PAGO-0001', 'ana.ramirez@seed.ciclistapp.test',    'Ciclista Pro',  date '2026-11-10', 'tok_seed_ana_visa',        129.00, timestamp '2026-11-10 10:15', 'pagado'),
    ('SEED-PAGO-0002', 'luis.hernandez@seed.ciclistapp.test', 'Ciclista Plus', date '2026-10-20', 'tok_seed_luis_mastercard',  59.00, timestamp '2026-10-20 18:30', 'pagado'),
    ('SEED-PAGO-0003', 'luis.hernandez@seed.ciclistapp.test', 'Ciclista Plus', date '2026-11-20', 'tok_seed_luis_mastercard',  59.00, timestamp '2026-11-20 08:00', 'rechazado'),
    ('SEED-PAGO-0004', 'sofia.torres@seed.ciclistapp.test',   'Ciclista Plus', date '2026-09-01', 'tok_seed_sofia_mp',         59.00, timestamp '2026-09-01 12:00', 'reembolsado'),
    ('SEED-PAGO-0005', 'ana.ramirez@seed.ciclistapp.test',    'Ciclista Plus', date '2026-10-10', null,                        59.00, timestamp '2026-10-10 10:00', 'pagado')
) as v(referencia, correo, plan, fecha_inicio, token, monto, fecha_pago, estado)
join usuario u          on u.correo = v.correo
join plan_suscripcion p on p.nombre = v.plan
join suscripcion s      on s.usuario_id = u.usuario_id and s.plan_id = p.plan_id and s.fecha_inicio = v.fecha_inicio
left join metodo_pago m on m.token_pago = v.token
on conflict (referencia) do nothing;
