-- =====================================================
-- 02 · Usuarios, roles, seguridad y sesiones
-- Todos los usuarios sembrados usan el dominio @seed.ciclistapp.test
-- (dominio .test reservado: nunca recibirá correo real). Con ese dominio
-- el reset localiza y elimina únicamente los datos sembrados.
--
-- Contraseña de desarrollo de TODOS los usuarios: Ciclista#2026
-- (hash bcrypt, coste 10). SOLO PARA DESARROLLO / QA.
-- =====================================================

insert into usuario (correo, password_hash, nombre, alias, activo, creado_en)
select v.correo, h.hash, v.nombre, v.alias, v.activo, v.creado_en
from (values
    ('admin@seed.ciclistapp.test',           'Administrador Ciclistapp', 'admin',         true,  date '2026-01-15'),
    ('ana.ramirez@seed.ciclistapp.test',     'Ana Ramírez',              'ana_bici',      true,  date '2026-03-10'),
    ('luis.hernandez@seed.ciclistapp.test',  'Luis Hernández',           'luis_ruta',     true,  date '2026-04-22'),
    ('sofia.torres@seed.ciclistapp.test',    'Sofía Torres',             'sofia_mtb',     true,  date '2026-06-05'),
    ('carlos.mendoza@seed.ciclistapp.test',  'Carlos Mendoza',           'carlos_urbano', false, date '2026-02-18')
) as v(correo, nombre, alias, activo, creado_en)
cross join (select '$2a$10$V7LSxwzkinCo80//H6PV8u.kZfbF13laQxhUlTWdewwfVoIhzwfeG'::varchar as hash) h
on conflict do nothing;

-- Roles: el administrador se asigna a sí mismo (asignado_por NULL) y él asigna el resto.
insert into usuario_rol (usuario_id, rol_id, asignado_por, asignado_en)
select u.usuario_id, r.rol_id, a.usuario_id, v.asignado_en
from (values
    ('admin@seed.ciclistapp.test',          'administrador', null::text,                        timestamp '2026-01-15 09:00'),
    ('ana.ramirez@seed.ciclistapp.test',    'ciclista',      'admin@seed.ciclistapp.test',      timestamp '2026-03-10 12:00'),
    ('luis.hernandez@seed.ciclistapp.test', 'ciclista',      'admin@seed.ciclistapp.test',      timestamp '2026-04-22 12:00'),
    ('sofia.torres@seed.ciclistapp.test',   'ciclista',      'admin@seed.ciclistapp.test',      timestamp '2026-06-05 12:00'),
    ('carlos.mendoza@seed.ciclistapp.test', 'ciclista',      'admin@seed.ciclistapp.test',      timestamp '2026-02-18 12:00')
) as v(correo, rol, asignado_por, asignado_en)
join usuario u on u.correo = v.correo
join rol r     on r.nombre = v.rol
left join usuario a on a.correo = v.asignado_por
on conflict do nothing;

insert into configuracion_seguridad (usuario_id, verificacion_dos_pasos, recibir_alertas_acceso, actualizado_en)
select u.usuario_id, v.dos_pasos, v.alertas, v.actualizado_en
from (values
    ('admin@seed.ciclistapp.test',          true,  true,  timestamp '2026-01-15 09:30'),
    ('ana.ramirez@seed.ciclistapp.test',    true,  true,  timestamp '2026-03-12 10:00'),
    ('luis.hernandez@seed.ciclistapp.test', false, true,  timestamp '2026-04-22 12:00'),
    ('sofia.torres@seed.ciclistapp.test',   false, false, timestamp '2026-06-20 18:45'),
    ('carlos.mendoza@seed.ciclistapp.test', false, true,  timestamp '2026-02-18 12:00')
) as v(correo, dos_pasos, alertas, actualizado_en)
join usuario u on u.correo = v.correo
on conflict (usuario_id) do nothing;

-- Sesiones: el hash del refresh token se deriva de una semilla fija (sha256),
-- así el seed es repetible sin guardar tokens reales. Incluye una sesión revocada.
-- Las IPs usan rangos reservados para documentación (RFC 5737).
insert into sesion_usuario
    (usuario_id, refresh_token_hash, direccion_ip, dispositivo, creado_en, expira_en, revocada_en)
select u.usuario_id,
       encode(sha256(convert_to(v.semilla, 'UTF8')), 'hex'),
       v.ip, v.dispositivo, v.creado_en, v.expira_en, v.revocada_en
from (values
    ('admin@seed.ciclistapp.test',          'seed-sesion-admin-1', '203.0.113.10',  'Chrome 140 · Windows 11',   timestamp '2026-11-30 08:00', timestamp '2026-12-30 08:00', null::timestamp),
    ('ana.ramirez@seed.ciclistapp.test',    'seed-sesion-ana-1',   '198.51.100.21', 'Android 15 · Pixel 8',      timestamp '2026-11-28 13:50', timestamp '2026-12-28 13:50', null::timestamp),
    ('ana.ramirez@seed.ciclistapp.test',    'seed-sesion-ana-2',   '198.51.100.22', 'iOS 26 · iPhone 16',        timestamp '2026-11-01 09:00', timestamp '2026-12-01 09:00', timestamp '2026-11-15 18:30'),
    ('luis.hernandez@seed.ciclistapp.test', 'seed-sesion-luis-1',  '203.0.113.45',  'Android 15 · Galaxy S24',   timestamp '2026-11-22 13:40', timestamp '2026-12-22 13:40', null::timestamp)
) as v(correo, semilla, ip, dispositivo, creado_en, expira_en, revocada_en)
join usuario u on u.correo = v.correo
on conflict (refresh_token_hash) do nothing;
