'use strict';

// Índice único (usuario_id, ruta_id): una ruta se guarda una sola vez por usuario.
const FAVORITAS = [
  { alias: 'ana_bici', ruta: 'patria_express', guardada_en: '2026-11-21T12:00:00Z' },
  { alias: 'ana_bici', ruta: 'ruta_trabajo_ana', guardada_en: '2026-11-12T13:05:00Z' }, // su propia ruta privada
  { alias: 'luis_ruta', ruta: 'americana_moderna', guardada_en: '2026-11-25T15:10:00Z' },
  { alias: 'sofia_mtb', ruta: 'americana_moderna', guardada_en: '2026-11-27T17:35:00Z' },
];

function buildFavoritas(ctx) {
  return FAVORITAS.map((s) => ({
    _id: ctx.id(`favorita.${s.alias}.${s.ruta}`),
    usuario_id: ctx.user(s.alias),
    ruta_id: ctx.id(`ruta.${s.ruta}`),
    guardada_en: new Date(s.guardada_en),
  }));
}

module.exports = { buildFavoritas };
