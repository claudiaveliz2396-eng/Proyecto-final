-- =====================================================
-- 90 · acciones_administrador (fase "post": se ejecuta DESPUÉS de sembrar MongoDB)
--
-- entidad_id guarda ObjectId de MongoDB (texto de 24 hex) para ciclovia, tramo,
-- ruta e incidencia, y el usuario_id (como texto) para 'usuario'.
-- {{id:...}} se sustituye al cargar el archivo por el mismo ObjectId determinista
-- que usa el seed de MongoDB (ver src/ids.js), por eso ambas bases coinciden.
-- =====================================================

insert into acciones_administrador (realizado_por, entidad_afectada, entidad_id, realizado_en)
select a.usuario_id, v.entidad, v.entidad_id, v.realizado_en
from (values
    ('ciclovia',   '{{id:ciclovia.chapultepec}}',                              timestamp '2026-11-05 10:00'),
    ('tramo',      '{{id:tramo.patria_sur}}',                                  timestamp '2026-11-17 12:30'),
    ('incidencia', '{{id:incidencia.bache_chapultepec}}',                      timestamp '2026-11-26 16:20'),
    ('incidencia', '{{id:incidencia.semaforo_duplicado}}',                     timestamp '2026-11-22 11:00'),
    ('ruta',       '{{id:ruta.tour_tlaquepaque}}',                             timestamp '2026-11-30 10:00'),
    ('usuario',    (select usuario_id::text from usuario where alias = 'carlos_urbano'),
                                                                               timestamp '2026-11-27 11:00')
) as v(entidad, entidad_id, realizado_en)
cross join (select usuario_id from usuario where correo = 'admin@seed.ciclistapp.test') a
where not exists (
    select 1 from acciones_administrador x
    where x.realizado_por = a.usuario_id
      and x.entidad_afectada = v.entidad
      and x.entidad_id = v.entidad_id
      and x.realizado_en = v.realizado_en
);
