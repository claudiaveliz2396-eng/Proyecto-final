-- =====================================================
-- 01 · Catálogos: rol, plan_suscripcion
-- Idempotente: ON CONFLICT sobre la clave natural (nombre).
-- =====================================================

insert into rol (nombre, descripcion) values
    ('administrador', 'Acceso completo al panel administrativo de Ciclistapp'),
    ('ciclista',      'Usuario ciclista estándar')
on conflict (nombre) do nothing;

insert into plan_suscripcion
    (nombre, descripcion, precio_mensual, duracion_dias,
     rutas_personalizadas, historial_avanzado, soporte_prioritario, activo)
values
    ('Gratuito',      'Funciones básicas: mapa, ciclovías y reporte de incidencias',                0.00, 30, false, false, false, true),
    ('Ciclista Plus', 'Historial avanzado de recorridos y estadísticas detalladas',                59.00, 30, false, true,  false, true),
    ('Ciclista Pro',  'Rutas personalizadas, historial avanzado y soporte prioritario',           129.00, 30, true,  true,  true,  true),
    ('Plan Fundador', 'Plan descontinuado para los primeros usuarios (ya no se ofrece)',           49.00, 30, true,  false, false, false)
on conflict (nombre) do nothing;
