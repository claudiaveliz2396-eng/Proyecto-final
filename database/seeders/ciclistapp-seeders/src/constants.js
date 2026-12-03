'use strict';

module.exports = {
  // Todos los usuarios sembrados usan este dominio (.test está reservado: nunca recibe correo real).
  SEED_DOMAIN: 'seed.ciclistapp.test',

  PG_TABLES: [
    'usuario', 'rol', 'usuario_rol', 'sesion_usuario', 'configuracion_seguridad',
    'acciones_administrador', 'configuracion_sistema', 'reportes_admin',
    'plan_suscripcion', 'suscripcion', 'metodo_pago', 'pago', 'bicicleta',
  ],

  MONGO_COLLECTIONS: [
    'ciclovias', 'rutas', 'recorridos', 'incidencias',
    'puntos_interes', 'notificaciones', 'rutas_favoritas',
  ],
};
