-- =====================================================
-- 04 · bicicleta
-- Cubre varios valores del CHECK de tipo y una bicicleta inactiva.
-- Los recorridos de MongoDB referencian estas filas por bicicleta_id.
-- =====================================================

insert into bicicleta (usuario_id, nombre, tipo, marca, modelo, rodada, activa, creada_en)
select u.usuario_id, v.nombre, v.tipo, v.marca, v.modelo, v.rodada, v.activa, v.creada_en
from (values
    ('ana.ramirez@seed.ciclistapp.test',    'Urbana diaria',      'urbana',    'Benotto',     'Cityline',     '26',   true,  timestamp '2026-03-12 10:00'),
    ('ana.ramirez@seed.ciclistapp.test',    'Eléctrica',          'electrica', 'Vairo',       'E-City',       '700c', true,  timestamp '2026-08-02 17:20'),
    ('luis.hernandez@seed.ciclistapp.test', 'Ruta fin de semana', 'ruta',      'Giant',       'Contend AR 3', '700c', true,  timestamp '2026-04-25 09:10'),
    ('sofia.torres@seed.ciclistapp.test',   'MTB Trail',          'montaña',   'Specialized', 'Rockhopper',   '29',   true,  timestamp '2026-06-08 08:00'),
    ('sofia.torres@seed.ciclistapp.test',   'Plegable de viaje',  'plegable',  'Dahon',       'Vybe D7',      '20',   false, timestamp '2026-07-14 19:30'),
    ('carlos.mendoza@seed.ciclistapp.test', 'Híbrida',           'hibrida',   'Trek',        'Dual Sport 1', '700c', true,  timestamp '2026-02-20 11:00')
) as v(correo, nombre, tipo, marca, modelo, rodada, activa, creada_en)
join usuario u on u.correo = v.correo
where not exists (
    select 1 from bicicleta b where b.usuario_id = u.usuario_id and b.nombre = v.nombre
);
