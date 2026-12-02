'use strict';

const { round, point } = require('./geo');

const RUTAS = [
  {
    key: 'americana_moderna', alias: 'ana_bici', nombre: 'Americana a Moderna',
    descripcion: 'Recorrido tranquilo por la ciclovía de Chapultepec, ideal para domingos.',
    dificultad: 'facil', publica: true, activa: true, creada_en: '2026-10-15T16:00:00Z',
    tramos: ['chapultepec_norte', 'chapultepec_sur'],
    puntos: ['estacion_chapultepec_01', 'taller_americana', 'estacion_chapultepec_02'],
    calificaciones: [
      { alias: 'luis_ruta', puntuacion: 5, comentario: 'Muy segura y bien señalizada.', creada_en: '2026-11-25T15:00:00Z' },
      { alias: 'sofia_mtb', puntuacion: 4, comentario: 'Buen ritmo para un paseo familiar.', creada_en: '2026-11-27T17:30:00Z' },
    ],
  },
  {
    key: 'patria_express', alias: 'luis_ruta', nombre: 'Patria Express',
    descripcion: 'Tramo rápido por Patria Norte, con paradas de servicio al inicio y al final.',
    dificultad: 'media', publica: true, activa: true, creada_en: '2026-11-02T14:00:00Z',
    tramos: ['patria_norte'],
    puntos: ['biciestacionamiento_patria', 'tienda_ciclo_zapopan'],
    calificaciones: [
      { alias: 'ana_bici', puntuacion: 4, comentario: null, creada_en: '2026-11-20T13:10:00Z' },
    ],
  },
  {
    key: 'tour_tlaquepaque', alias: 'sofia_mtb', nombre: 'Tour Tlaquepaque',
    descripcion: 'Recorrido por Revolución con tramos empedrados cerca del centro; requiere buena condición.',
    dificultad: 'dificil', publica: true, activa: true, creada_en: '2026-10-28T15:30:00Z',
    tramos: ['revolucion_poniente', 'revolucion_oriente'],
    puntos: ['bebedero_tlaquepaque', 'parque_tlaquepaque'],
    calificaciones: [],
  },
  {
    // Ruta privada: solo la ve su autora (plan Ciclista Pro permite rutas personalizadas).
    key: 'ruta_trabajo_ana', alias: 'ana_bici', nombre: 'Mi ruta al trabajo',
    descripcion: 'Trayecto diario de casa a la oficina.',
    dificultad: 'facil', publica: false, activa: true, creada_en: '2026-11-12T13:00:00Z',
    tramos: ['chapultepec_sur'],
    puntos: [],
    calificaciones: [],
  },
];

const RUTA_BY_KEY = Object.fromEntries(RUTAS.map((r) => [r.key, r]));
const VELOCIDAD_ESTIMADA_KMH = 15;

/**
 * Cada ruta se arma a partir de sus tramos, así que inicio, fin, distancia y duración
 * se derivan de la ciclovía (no se capturan a mano) y siempre son coherentes con ella.
 */
function buildRutas(ctx, { tramos, puntos }) {
  return RUTAS.map((r) => {
    const t = r.tramos.map((k) => {
      if (!tramos[k]) throw new Error(`Ruta ${r.key}: el tramo "${k}" no existe`);
      return tramos[k];
    });
    const distancia_m = round(t.reduce((s, x) => s + x.longitud_m, 0), 1);
    return {
      _id: ctx.id(`ruta.${r.key}`),
      creada_por: ctx.user(r.alias),
      nombre: r.nombre,
      descripcion: r.descripcion,
      ubicacion_inicio: point(t[0].ini),
      ubicacion_fin: point(t[t.length - 1].fin),
      distancia_m,
      duracion_estimada_min: Math.max(1, Math.ceil((distancia_m / 1000 / VELOCIDAD_ESTIMADA_KMH) * 60)),
      dificultad: r.dificultad,
      publica: r.publica,
      activa: r.activa,
      creada_en: new Date(r.creada_en),
      tramos_secuencia: t.map((x, i) => ({ tramo_id: x.tramo_id, orden: i + 1 })),
      puntos_interes_secuencia: r.puntos.map((k, i) => {
        if (!puntos[k]) throw new Error(`Ruta ${r.key}: el punto de interés "${k}" no existe`);
        return { punto_interes_id: puntos[k], orden: i + 1 };
      }),
      calificaciones: r.calificaciones.map((c) => ({
        usuario_id: ctx.user(c.alias),
        puntuacion: c.puntuacion,
        comentario: c.comentario,
        creada_en: new Date(c.creada_en),
      })),
    };
  });
}

module.exports = { RUTAS, RUTA_BY_KEY, buildRutas };
