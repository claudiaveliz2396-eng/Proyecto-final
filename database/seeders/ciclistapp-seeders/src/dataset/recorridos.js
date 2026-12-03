'use strict';

const { round, point, alongPolyline, mulberry32 } = require('./geo');
const { RUTA_BY_KEY } = require('./rutas');

// ruta = clave de una ruta de Mongo (se recorre su polilínea) o null para un recorrido libre,
// en cuyo caso `tramos` indica por dónde se pedaleó. `bici` es el nombre en la tabla bicicleta
// de PostgreSQL y debe pertenecer al mismo usuario.
const RECORRIDOS = [
  { key: 'ana_1', alias: 'ana_bici', bici: 'Urbana diaria', ruta: 'americana_moderna', inicio: '2026-11-28T20:05:00Z', velProm: 16.4, puntos: 8, estado: 'completado', seed: 11 },
  { key: 'ana_2_libre', alias: 'ana_bici', bici: 'Eléctrica', ruta: null, tramos: ['chapultepec_norte'], inicio: '2026-11-21T21:30:00Z', velProm: 21.3, puntos: 6, estado: 'completado', seed: 12 },
  { key: 'luis_1', alias: 'luis_ruta', bici: 'Ruta fin de semana', ruta: 'patria_express', inicio: '2026-11-22T14:00:00Z', velProm: 24.8, puntos: 7, estado: 'completado', seed: 21 },
  { key: 'sofia_1', alias: 'sofia_mtb', bici: 'MTB Trail', ruta: 'tour_tlaquepaque', inicio: '2026-11-29T16:40:00Z', velProm: 12.1, puntos: 5, estado: 'cancelado', fraccion: 0.6, seed: 31 },
  { key: 'ana_3_en_curso', alias: 'ana_bici', bici: 'Urbana diaria', ruta: 'ruta_trabajo_ana', inicio: '2026-12-01T22:30:00Z', velProm: 15, puntos: 3, estado: 'en_progreso', fraccion: 0.25, seed: 13 },
];

function buildRecorridos(ctx, { tramos }) {
  return RECORRIDOS.map((s) => {
    const tramoKeys = s.ruta ? RUTA_BY_KEY[s.ruta].tramos : s.tramos;
    const waypoints = [tramos[tramoKeys[0]].ini, ...tramoKeys.map((k) => tramos[k].fin)];
    const fraccion = s.fraccion ?? 1;
    const rng = mulberry32(s.seed);
    const { points, total } = alongPolyline(waypoints, s.puntos, fraccion);
    const inicio = new Date(s.inicio);
    const enCurso = s.estado === 'en_progreso';

    const velocidades = points.map((_, i) => (i === 0 ? 0 : round(s.velProm * (0.75 + 0.5 * rng()), 1)));
    let fin = null, distancia = null, duracion = null, prom = null, max = null;
    let tiempos;
    if (enCurso) {
      // Sigue en curso: sin fin ni totales; los puntos llegan cada 30 s.
      tiempos = points.map((_, i) => new Date(inicio.getTime() + i * 30000));
    } else {
      distancia = round(total * fraccion, 1);
      duracion = Math.round(distancia / (s.velProm / 3.6));
      fin = new Date(inicio.getTime() + duracion * 1000);
      prom = round((distancia / duracion) * 3.6, 1);
      max = round(Math.max(prom, ...velocidades), 1);
      tiempos = points.map((_, i) => new Date(inicio.getTime() + Math.round((duracion * 1000 * i) / (points.length - 1))));
    }

    return {
      _id: ctx.id(`recorrido.${s.key}`),
      usuario_id: ctx.user(s.alias),
      bicicleta_id: ctx.bike(s.alias, s.bici),
      ruta_id: s.ruta ? ctx.id(`ruta.${s.ruta}`) : null,
      inicio,
      fin,
      distancia_m: distancia,
      duracion_segundos: duracion,
      velocidad_promedio_kmh: prom,
      velocidad_maxima_kmh: max,
      estado: s.estado,
      puntos_gps: points.map((p, i) => ({
        coordenadas: point(p),
        altitud_m: round(1560 + (rng() * 12 - 6), 1), // Guadalajara ronda los 1,550 m
        velocidad_kmh: velocidades[i],
        registrado_en: tiempos[i],
      })),
    };
  });
}

module.exports = { buildRecorridos };
