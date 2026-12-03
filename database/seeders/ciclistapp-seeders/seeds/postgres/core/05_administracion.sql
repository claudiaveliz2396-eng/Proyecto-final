-- =====================================================
-- 05 · configuracion_sistema y reportes_admin
-- Los triggers trg_autor_* exigen que el autor tenga el rol 'administrador'
-- (asignado en 02_usuarios.sql, que se ejecuta antes por orden de nombre).
-- acciones_administrador se siembra en post/90_acciones_admin.sql porque sus
-- entidad_id apuntan a documentos de MongoDB que deben existir primero.
-- =====================================================

insert into configuracion_sistema (clave, valor, actualizado_por, actualizado_en)
select v.clave, v.valor, a.usuario_id, v.actualizado_en
from (values
    ('app.version_minima',               '1.0.0', timestamp '2026-10-01 09:00'),
    ('recorridos.intervalo_gps_segundos', '5',    timestamp '2026-10-01 09:05'),
    ('incidencias.radio_busqueda_metros', '500',  timestamp '2026-10-05 12:00'),
    ('suscripciones.dias_gracia',         '3',    timestamp '2026-10-10 10:30'),
    ('mantenimiento.activo',              'false', timestamp '2026-11-01 08:00')
) as v(clave, valor, actualizado_en)
cross join (select usuario_id from usuario where correo = 'admin@seed.ciclistapp.test') a
on conflict (clave) do nothing;

insert into reportes_admin (creado_por, titulo, contenido, creado_en)
select a.usuario_id, v.titulo, v.contenido, v.creado_en
from (values
    ('Resumen semanal de incidencias (semana 48)',
     'Se atendieron los reportes abiertos sobre baches y obras en los corredores Chapultepec y Patria. Pendiente: revisión de la inundación reportada en Revolución.',
     timestamp '2026-11-30 17:00'),
    ('Estado de suscripciones - noviembre 2026',
     'Resumen de altas, cancelaciones y pagos rechazados del mes. Se recomienda dar seguimiento a las renovaciones en estado pendiente.',
     timestamp '2026-11-30 17:30')
) as v(titulo, contenido, creado_en)
cross join (select usuario_id from usuario where correo = 'admin@seed.ciclistapp.test') a
where not exists (
    select 1 from reportes_admin r where r.creado_por = a.usuario_id and r.titulo = v.titulo
);
