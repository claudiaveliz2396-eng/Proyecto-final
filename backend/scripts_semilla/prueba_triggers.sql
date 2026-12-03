BEGIN;

-- 1. Preparación de datos de prueba
INSERT INTO rol (nombre, descripcion)
VALUES ('administrador', 'Acceso total'), ('ciclista', 'Usuario estándar')
ON CONFLICT (nombre) DO NOTHING;

INSERT INTO usuario (correo, password_hash, nombre, alias)
VALUES
    ('admin_test@ciclistapp.mx', 'hash_dummy_1', 'Admin Prueba', 'admin_test'),
    ('ciclista_test@ciclistapp.mx', 'hash_dummy_2', 'Ciclista Prueba', 'ciclista_test');

INSERT INTO usuario_rol (usuario_id, rol_id)
SELECT u.usuario_id, r.rol_id
FROM usuario u, rol r
WHERE u.alias = 'admin_test' AND r.nombre = 'administrador';

INSERT INTO plan_suscripcion (nombre, precio_mensual, duracion_dias)
VALUES ('Plan Pro Test', 99.00, 30);

INSERT INTO suscripcion (usuario_id, plan_id, fecha_inicio, fecha_fin)
SELECT u.usuario_id, p.plan_id, CURRENT_DATE, CURRENT_DATE + 30
FROM usuario u, plan_suscripcion p
WHERE u.alias = 'ciclista_test' AND p.nombre = 'Plan Pro Test';

INSERT INTO metodo_pago (usuario_id, tipo, ultimos_cuatro, token_pago)
SELECT usuario_id, 'tarjeta', '4242', 'tok_ciclista_test'
FROM usuario WHERE alias = 'ciclista_test';

INSERT INTO metodo_pago (usuario_id, tipo, ultimos_cuatro, token_pago)
SELECT usuario_id, 'tarjeta', '9999', 'tok_admin_test'
FROM usuario WHERE alias = 'admin_test';

-- 2. Prueba Trigger trg_usuario_del_pago (autocompleta usuario_id desde suscripcion)
INSERT INTO pago (suscripcion_id, metodo_pago_id, monto, estado, referencia)
SELECT s.suscripcion_id, m.metodo_pago_id, 99.00, 'pagado', 'REF-OK-001'
FROM suscripcion s
JOIN usuario u ON u.usuario_id = s.usuario_id
JOIN metodo_pago m ON m.usuario_id = u.usuario_id
WHERE u.alias = 'ciclista_test';

SELECT pago_id, suscripcion_id, usuario_id, monto, referencia
FROM pago WHERE referencia = 'REF-OK-001';

-- 3. Prueba Triggers verificar_autor_administrativo()
INSERT INTO acciones_administrador (realizado_por, entidad_afectada, entidad_id)
SELECT usuario_id, 'bicicleta', '1'
FROM usuario WHERE alias = 'admin_test';

INSERT INTO reportes_admin (creado_por, titulo, contenido)
SELECT usuario_id, 'Reporte mensual', 'Todo operando correctamente.'
FROM usuario WHERE alias = 'admin_test';

INSERT INTO configuracion_sistema (clave, valor, actualizado_por)
VALUES ('modo_mantenimiento', 'false', NULL);

-- Revierte todo para dejar la base de datos intacta tras la demostración
ROLLBACK;
