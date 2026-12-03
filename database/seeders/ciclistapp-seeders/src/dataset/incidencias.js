'use strict';

const { point, lerp } = require('./geo');

// `historial` = [alias, estado_nuevo, comentario, fecha]. El estado final de la incidencia y su
// fecha de resolución se derivan del último cambio, así nunca se contradicen.
// Un mismo tramo/ubicación puede ser null (incidencia sin tramo asociado, solo con ubicación).
const INCIDENCIAS = [
  {
    key: 'bache_chapultepec', alias: 'luis_ruta', tramo: 'chapultepec_norte', t: 0.4, tipo: 'bache', nivel: 'media',
    descripcion: 'Bache de unos 40 cm de diámetro sobre el carril ciclista.',
    historial: [
      ['luis_ruta', 'reportada', null, '2026-11-20T14:40:00Z'],
      ['admin', 'en_revision', 'Se asigna a la cuadrilla de bacheo.', '2026-11-21T15:00:00Z'],
      ['admin', 'resuelta', 'Bache reparado y señalizado.', '2026-11-26T22:20:00Z'],
    ],
  },
  {
    key: 'obra_patria_sur', alias: 'sofia_mtb', tramo: 'patria_sur', t: 0.5, tipo: 'obra', nivel: 'alta',
    descripcion: 'Obra de repavimentación que bloquea el carril ciclista en todo el tramo.',
    historial: [
      ['sofia_mtb', 'reportada', null, '2026-11-15T19:10:00Z'],
      ['admin', 'en_revision', 'Se desactiva el tramo mientras dure la obra.', '2026-11-16T16:00:00Z'],
    ],
  },
  {
    key: 'inseguridad_chapultepec_sur', alias: 'ana_bici', tramo: 'chapultepec_sur', t: 0.7, tipo: 'inseguridad', nivel: 'alta',
    descripcion: 'Zona con poca iluminación por la noche; se han reportado robos de bicicletas.',
    historial: [['ana_bici', 'reportada', null, '2026-11-30T19:50:00Z']],
  },
  {
    key: 'semaforo_duplicado', alias: 'sofia_mtb', tramo: null, ubicacion: [-103.3858, 20.669], tipo: 'semaforo', nivel: 'baja',
    descripcion: 'El semáforo peatonal no da tiempo suficiente para cruzar en bicicleta.',
    historial: [
      ['sofia_mtb', 'reportada', null, '2026-11-22T15:30:00Z'],
      ['admin', 'descartada', 'Duplicada de un reporte previo.', '2026-11-22T17:00:00Z'],
    ],
  },
  {
    key: 'inundacion_revolucion', alias: 'luis_ruta', tramo: 'revolucion_oriente', t: 0.5, tipo: 'inundacion', nivel: 'critica',
    descripcion: 'Encharcamiento que cubre todo el carril ciclista después de la lluvia.',
    historial: [
      ['luis_ruta', 'reportada', null, '2026-11-29T21:15:00Z'],
      ['admin', 'en_revision', 'Se solicita revisión del drenaje al municipio.', '2026-11-30T15:00:00Z'],
    ],
  },
];

function buildIncidencias(ctx, { tramos }) {
  return INCIDENCIAS.map((s) => {
    let tramo_id = null;
    let ubicacion;
    if (s.tramo) {
      const t = tramos[s.tramo];
      if (!t) throw new Error(`Incidencia ${s.key}: el tramo "${s.tramo}" no existe`);
      tramo_id = t.tramo_id;
      ubicacion = point(lerp(t.ini, t.fin, s.t)); // sobre el propio tramo
    } else {
      ubicacion = point(s.ubicacion);
    }

    let anterior = null;
    const historial_estados = s.historial.map(([alias, estado_nuevo, comentario, fecha]) => {
      const entry = {
        cambiado_por: ctx.user(alias),
        estado_anterior: anterior,
        estado_nuevo,
        comentario,
        cambiado_en: new Date(fecha),
      };
      anterior = estado_nuevo;
      return entry;
    });
    const ultimo = historial_estados[historial_estados.length - 1];

    return {
      _id: ctx.id(`incidencia.${s.key}`),
      usuario_id: ctx.user(s.alias),
      tramo_id,
      tipo: s.tipo,
      descripcion: s.descripcion,
      ubicacion,
      nivel: s.nivel,
      estado: ultimo.estado_nuevo,
      reportada_en: historial_estados[0].cambiado_en,
      resuelta_en: ultimo.estado_nuevo === 'resuelta' ? ultimo.cambiado_en : null,
      historial_estados,
    };
  });
}

module.exports = { buildIncidencias };
