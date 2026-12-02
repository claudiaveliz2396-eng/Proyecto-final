'use strict';

const { round, haversineM, point } = require('./geo');

// Datos ilustrativos: nombres, colonias y coordenadas son aproximados y solo sirven para desarrollo.
const MUN = {
  gdl: { municipio: 'Guadalajara', clave_inegi: '14039' },
  zap: { municipio: 'Zapopan', clave_inegi: '14120' },
  tlaq: { municipio: 'San Pedro Tlaquepaque', clave_inegi: '14098' },
};
const colonia = (nombre_colonia, mun, codigo_postal, es_principal) => ({
  nombre_colonia,
  codigo_postal,
  municipio: MUN[mun].municipio,
  clave_inegi: MUN[mun].clave_inegi,
  es_principal,
});

// Coordenadas [longitud, latitud].
const CICLOVIAS = [
  {
    key: 'chapultepec',
    nombre: 'Ciclovía Av. Chapultepec',
    descripcion: 'Ciclovía bidireccional del corredor Chapultepec, con conexión a estaciones de bicicletas.',
    fecha_alta: '2025-06-15',
    activa: true,
    tramos: [
      { key: 'chapultepec_norte', nombre: 'Chapultepec Norte', ini: [-103.3866, 20.6742], fin: [-103.3855, 20.666], sentido: 'bidireccional', activo: true,
        colonias: [colonia('Americana', 'gdl', '44160', true), colonia('Lafayette', 'gdl', '44150', false)] },
      { key: 'chapultepec_sur', nombre: 'Chapultepec Sur', ini: [-103.3855, 20.666], fin: [-103.384, 20.658], sentido: 'bidireccional', activo: true,
        colonias: [colonia('Moderna', 'gdl', '44190', true), colonia('Americana', 'gdl', '44160', false)] },
    ],
  },
  {
    key: 'patria',
    nombre: 'Ciclovía Av. Patria',
    descripcion: 'Ciclovía del corredor Patria en Zapopan. El tramo sur está en obra y se encuentra desactivado.',
    fecha_alta: '2025-09-01',
    activa: true,
    tramos: [
      { key: 'patria_norte', nombre: 'Patria Norte', ini: [-103.4163, 20.72], fin: [-103.4178, 20.71], sentido: 'bidireccional', activo: true,
        colonias: [colonia('Ciudad Granja', 'zap', null, true)] },
      { key: 'patria_sur', nombre: 'Patria Sur', ini: [-103.4178, 20.71], fin: [-103.419, 20.7], sentido: 'bidireccional', activo: false,
        colonias: [colonia('Jardines Vallarta', 'zap', null, true)] },
    ],
  },
  {
    key: 'revolucion',
    nombre: 'Ciclovía Av. Revolución',
    descripcion: 'Ciclovía de San Pedro Tlaquepaque con dos tramos continuos.',
    fecha_alta: '2026-02-10',
    activa: true,
    tramos: [
      { key: 'revolucion_poniente', nombre: 'Revolución Poniente', ini: [-103.325, 20.6445], fin: [-103.312, 20.642], sentido: 'oriente-poniente', activo: true,
        colonias: [colonia('Tlaquepaque Centro', 'tlaq', '45500', true)] },
      { key: 'revolucion_oriente', nombre: 'Revolución Oriente', ini: [-103.312, 20.642], fin: [-103.299, 20.639], sentido: 'oriente-poniente', activo: true,
        colonias: [colonia('Tlaquepaque Centro', 'tlaq', '45500', true)] },
    ],
  },
];

/** Devuelve los documentos y un índice de tramos (clave -> datos) para los demás builders. */
function buildCiclovias(ctx) {
  const tramos = {};
  const docs = CICLOVIAS.map((c) => ({
    _id: ctx.id(`ciclovia.${c.key}`),
    nombre: c.nombre,
    descripcion: c.descripcion,
    fecha_alta: new Date(`${c.fecha_alta}T00:00:00Z`),
    activa: c.activa,
    tramos: c.tramos.map((t) => {
      const tramo_id = ctx.id(`tramo.${t.key}`);
      const longitud_m = round(haversineM(t.ini, t.fin), 1); // coherente con las coordenadas
      tramos[t.key] = { tramo_id, ini: t.ini, fin: t.fin, longitud_m, activo: t.activo };
      return {
        tramo_id,
        nombre: t.nombre,
        ubicacion_inicio: point(t.ini),
        ubicacion_fin: point(t.fin),
        longitud_m,
        sentido: t.sentido,
        activo: t.activo,
        colonias_asociadas: t.colonias,
      };
    }),
  }));
  return { docs, tramos };
}

module.exports = { buildCiclovias };
