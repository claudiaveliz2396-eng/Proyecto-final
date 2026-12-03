'use strict';

const crypto = require('crypto');

/**
 * ObjectId determinista (24 hex) a partir de una clave lógica, p. ej. "ruta.americana_moderna".
 * Es lo que mantiene sincronizadas las dos bases sin depender del orden de inserción:
 *   - MongoDB usa este valor como _id / tramo_id / referencias entre documentos.
 *   - PostgreSQL lo recibe vía {{id:clave}} en seeds/postgres/post/*.sql
 *     (acciones_administrador.entidad_id).
 * Volver a sembrar produce exactamente los mismos _id (upsert, sin duplicados).
 */
function idHex(key) {
  return crypto.createHash('sha1').update(`ciclistapp-seed:${key}`).digest('hex').slice(0, 24);
}

module.exports = { idHex };
