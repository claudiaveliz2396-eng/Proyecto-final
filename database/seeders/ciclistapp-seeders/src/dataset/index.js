'use strict';

const { idHex } = require('../ids');
const { buildCiclovias } = require('./ciclovias');
const { buildPuntos } = require('./puntos');
const { buildRutas } = require('./rutas');
const { buildRecorridos } = require('./recorridos');
const { buildIncidencias } = require('./incidencias');
const { buildNotificaciones } = require('./notificaciones');
const { buildFavoritas } = require('./favoritas');

/**
 * Arma todos los documentos de MongoDB.
 *   refs    : IDs reales de PostgreSQL (postgres.loadRefs). Los documentos guardan esos IDs como
 *             referencias lógicas, por eso Mongo se siembra DESPUÉS de PostgreSQL.
 *   oid     : (hex) => ObjectId. Se inyecta para no depender del driver (en los tests es un simulado).
 *   lenient : si falta una referencia usa 0 en vez de fallar. Solo se usa en el reset y en la
 *             validación contra el esquema, donde únicamente importan los _id / tipos.
 */
function buildMongoDataset({ refs, oid, lenient = false }) {
  const lookup = (group, key) => {
    const v = refs[group]?.[key];
    if (v !== undefined) return v;
    if (lenient) return 0;
    throw new Error(`Falta la referencia ${group}["${key}"] en PostgreSQL: ¿corrió antes el seed de PostgreSQL?`);
  };
  const ctx = {
    id: (key) => oid(idHex(key)),
    user: (alias) => lookup('usuarios', alias),
    bike: (alias, nombre) => lookup('bicicletas', `${alias}/${nombre}`),
    sub: (aliasEstado) => lookup('suscripciones', aliasEstado),
    pago: (referencia) => lookup('pagos', referencia),
  };

  const { docs: ciclovias, tramos } = buildCiclovias(ctx);
  const { docs: puntos_interes, puntos } = buildPuntos(ctx);
  return {
    ciclovias,
    puntos_interes,
    rutas: buildRutas(ctx, { tramos, puntos }),
    recorridos: buildRecorridos(ctx, { tramos }),
    incidencias: buildIncidencias(ctx, { tramos }),
    notificaciones: buildNotificaciones(ctx),
    rutas_favoritas: buildFavoritas(ctx),
  };
}

module.exports = { buildMongoDataset };
