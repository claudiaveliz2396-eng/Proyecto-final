-- =====================================================
-- RESET de datos sembrados (solo PostgreSQL)
-- Elimina únicamente lo que pertenece a los usuarios @seed.ciclistapp.test
-- (más las claves de configuración que ellos actualizaron). No toca datos reales
-- ni los catálogos rol / plan_suscripcion.
-- El orden respeta los ON DELETE RESTRICT: pago -> (acciones, reportes) -> usuario.
-- =====================================================

delete from pago
 where usuario_id in (select usuario_id from usuario where correo like '%@seed.ciclistapp.test');

delete from acciones_administrador
 where realizado_por in (select usuario_id from usuario where correo like '%@seed.ciclistapp.test');

delete from reportes_admin
 where creado_por in (select usuario_id from usuario where correo like '%@seed.ciclistapp.test');

delete from configuracion_sistema
 where actualizado_por in (select usuario_id from usuario where correo like '%@seed.ciclistapp.test');

-- Cascada: usuario_rol, sesion_usuario, configuracion_seguridad, suscripcion, metodo_pago, bicicleta.
delete from usuario where correo like '%@seed.ciclistapp.test';
