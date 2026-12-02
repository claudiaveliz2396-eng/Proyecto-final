'use strict';

// Cada notificación referencia lo que la originó:
//   incidencia / ruta         -> referencia_mongo_id (ObjectId de Mongo)
//   pago / suscripcion        -> referencia_sql_id   (SERIAL de PostgreSQL; el campo es ambiguo
//                                                     y `tipo` indica de qué tabla viene)
//   sistema                   -> sin referencia
// `leida_min` = minutos entre creada_en y leida_en (null = sin leer).
const NOTIFICACIONES = [
  { key: 'luis_bache_resuelto', alias: 'luis_ruta', tipo: 'incidencia', ref: { mongo: 'incidencia.bache_chapultepec' },
    titulo: 'Tu reporte fue resuelto', mensaje: 'El bache que reportaste en Chapultepec Norte ya fue reparado.', creada_en: '2026-11-26T22:21:00Z', leida_min: 180 },
  { key: 'sofia_obra_revision', alias: 'sofia_mtb', tipo: 'incidencia', ref: { mongo: 'incidencia.obra_patria_sur' },
    titulo: 'Tu reporte está en revisión', mensaje: 'Estamos revisando la obra que reportaste en Patria Sur.', creada_en: '2026-11-16T16:01:00Z', leida_min: null },
  { key: 'ana_pago_recibido', alias: 'ana_bici', tipo: 'pago', ref: { pago: 'SEED-PAGO-0001' },
    titulo: 'Pago recibido', mensaje: 'Recibimos tu pago del plan Ciclista Pro. ¡Gracias!', creada_en: '2026-11-10T16:16:00Z', leida_min: 45 },
  { key: 'luis_pago_rechazado', alias: 'luis_ruta', tipo: 'pago', ref: { pago: 'SEED-PAGO-0003' },
    titulo: 'Pago rechazado', mensaje: 'No pudimos procesar tu pago. Actualiza tu método de pago para renovar.', creada_en: '2026-11-20T14:01:00Z', leida_min: null },
  { key: 'luis_renovacion_pendiente', alias: 'luis_ruta', tipo: 'suscripcion', ref: { suscripcion: 'luis_ruta:pendiente' },
    titulo: 'Renovación pendiente', mensaje: 'Tu suscripción Ciclista Plus sigue pendiente de pago.', creada_en: '2026-11-21T15:00:00Z', leida_min: null },
  { key: 'ana_nueva_calificacion', alias: 'ana_bici', tipo: 'ruta', ref: { mongo: 'ruta.americana_moderna' },
    titulo: 'Nueva calificación en tu ruta', mensaje: 'Luis calificó tu ruta "Americana a Moderna" con 5 estrellas.', creada_en: '2026-11-25T15:05:00Z', leida_min: 600 },
  { key: 'sofia_suscripcion_cancelada', alias: 'sofia_mtb', tipo: 'suscripcion', ref: { suscripcion: 'sofia_mtb:cancelada' },
    titulo: 'Suscripción cancelada', mensaje: 'Tu suscripción Ciclista Plus fue cancelada y tu pago reembolsado.', creada_en: '2026-09-15T18:00:00Z', leida_min: 20 },
  { key: 'ana_bienvenida_pro', alias: 'ana_bici', tipo: 'sistema', ref: null,
    titulo: 'Bienvenida a Ciclista Pro', mensaje: 'Ya puedes crear rutas personalizadas y consultar tu historial avanzado.', creada_en: '2026-11-10T16:20:00Z', leida_min: 30 },
  { key: 'carlos_cuenta_desactivada', alias: 'carlos_urbano', tipo: 'sistema', ref: null,
    titulo: 'Cuenta desactivada', mensaje: 'Tu cuenta fue desactivada. Contacta a soporte si crees que fue un error.', creada_en: '2026-11-27T17:00:00Z', leida_min: null },
];

function buildNotificaciones(ctx) {
  return NOTIFICACIONES.map((s) => {
    const creada_en = new Date(s.creada_en);
    const leida = s.leida_min != null;
    const ref = s.ref || {};
    return {
      _id: ctx.id(`notificacion.${s.key}`),
      usuario_id: ctx.user(s.alias),
      referencia_mongo_id: ref.mongo ? ctx.id(ref.mongo) : null,
      referencia_sql_id: ref.pago ? ctx.pago(ref.pago) : ref.suscripcion ? ctx.sub(ref.suscripcion) : null,
      tipo: s.tipo,
      titulo: s.titulo,
      mensaje: s.mensaje,
      leida,
      creada_en,
      leida_en: leida ? new Date(creada_en.getTime() + s.leida_min * 60000) : null,
    };
  });
}

module.exports = { buildNotificaciones };
