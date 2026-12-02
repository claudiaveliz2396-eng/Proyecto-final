'use strict';

const { point } = require('./geo');

const PUNTOS = [
  { key: 'taller_americana', nombre: 'Taller BiciExpress Americana', tipo: 'taller', ubicacion: [-103.386, 20.67],
    descripcion: 'Reparación y ajuste de bicicletas, refacciones básicas.', direccion: 'Colonia Americana, Guadalajara' },
  { key: 'estacion_chapultepec_01', nombre: 'Estación Chapultepec 01', tipo: 'estacion_bicicletas', ubicacion: [-103.3862, 20.6735],
    descripcion: 'Estación de bicicletas compartidas.', direccion: 'Chapultepec Norte, Guadalajara',
    estacion: { capacidad: 20, bicicletas_disponibles: 12, estado: 'activa', apertura: '05:00', cierre: '23:00', actualizada: '2026-12-01T22:00:00Z' } },
  { key: 'estacion_chapultepec_02', nombre: 'Estación Chapultepec 02', tipo: 'estacion_bicicletas', ubicacion: [-103.3852, 20.659],
    descripcion: 'Estación de bicicletas compartidas (en mantenimiento).', direccion: 'Chapultepec Sur, Guadalajara',
    estacion: { capacidad: 16, bicicletas_disponibles: 0, estado: 'mantenimiento', apertura: '05:00', cierre: '23:00', actualizada: '2026-11-30T18:00:00Z' } },
  { key: 'clinica_americana', nombre: 'Clínica de urgencias Americana', tipo: 'hospital', ubicacion: [-103.3875, 20.6712],
    descripcion: 'Atención de urgencias las 24 horas.', direccion: 'Colonia Americana, Guadalajara' },
  { key: 'biciestacionamiento_patria', nombre: 'Biciestacionamiento Patria', tipo: 'estacionamiento', ubicacion: [-103.417, 20.715],
    descripcion: 'Estacionamiento techado para bicicletas.', direccion: 'Av. Patria, Zapopan' },
  { key: 'tienda_ciclo_zapopan', nombre: 'Ciclo Zapopan', tipo: 'tienda', ubicacion: [-103.4165, 20.718],
    descripcion: 'Tienda de bicicletas y accesorios.', direccion: 'Av. Patria, Zapopan' },
  { key: 'bebedero_tlaquepaque', nombre: 'Bebedero Revolución', tipo: 'agua', ubicacion: [-103.318, 20.643],
    descripcion: 'Bebedero público para ciclistas.', direccion: 'Av. Revolución, Tlaquepaque' },
  { key: 'parque_tlaquepaque', nombre: 'Parque lineal Revolución', tipo: 'parque', ubicacion: [-103.305, 20.6405],
    descripcion: 'Parque con bancas y sombra, junto a la ciclovía.', direccion: 'Av. Revolución, Tlaquepaque' },
];

function buildPuntos(ctx) {
  const puntos = {};
  const docs = PUNTOS.map((p) => {
    const _id = ctx.id(`punto.${p.key}`);
    puntos[p.key] = _id;
    const e = p.estacion;
    return {
      _id,
      nombre: p.nombre,
      tipo: p.tipo,
      descripcion: p.descripcion,
      ubicacion: point(p.ubicacion),
      direccion: p.direccion,
      activo: true,
      // Solo las estaciones traen detalles; capacidad = bicicletas + espacios.
      detalles_estacion: e
        ? {
            capacidad: e.capacidad,
            bicicletas_disponibles: e.bicicletas_disponibles,
            espacios_disponibles: e.capacidad - e.bicicletas_disponibles,
            horario_apertura: e.apertura,
            horario_cierre: e.cierre,
            estado: e.estado,
            actualizada_en: new Date(e.actualizada),
          }
        : null,
    };
  });
  return { docs, puntos };
}

module.exports = { buildPuntos };
