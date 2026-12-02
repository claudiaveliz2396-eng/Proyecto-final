'use strict';

const { seedFiles, resetSteps } = require('./sql');
const { SEED_DOMAIN, PG_TABLES } = require('./constants');

/**
 * `query` es una función async (sql) => filas[]. Con el driver `pg` es
 * (sql) => client.query(sql).then(r => r.rows); los tests la implementan con psql.
 */

/** Ejecuta los pasos en una sola transacción: o se aplica todo o nada. */
async function runInTransaction(client, steps) {
  await client.query('BEGIN');
  try {
    for (const step of steps) {
      try {
        await client.query(step.sql);
      } catch (err) {
        err.message = `${step.name}: ${err.message}`;
        throw err;
      }
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}

const applyPhase = (client, phase) => runInTransaction(client, seedFiles(phase));
const resetSeedData = (client) => runInTransaction(client, resetSteps());

async function assertSchema(client) {
  const { rows } = await client.query(
    `select t as tabla from unnest($1::text[]) t where to_regclass('public.' || t) is null`,
    [PG_TABLES],
  );
  if (rows.length) {
    throw new Error(
      `Faltan tablas en PostgreSQL (¿aplicaste DDLciclistapp.sql?): ${rows.map((r) => r.tabla).join(', ')}`,
    );
  }
}

/**
 * IDs reales (SERIAL) de los datos sembrados, indexados por clave natural.
 * Es el puente PostgreSQL -> MongoDB: los documentos de Mongo guardan estos IDs.
 */
async function loadRefs(query) {
  const seed = `u.correo like '%@${SEED_DOMAIN}'`;
  const toMap = (rows, key, value) => Object.fromEntries(rows.map((r) => [key(r), value(r)]));

  const usuarios = await query(`select u.alias, u.usuario_id from usuario u where ${seed}`);
  const bicicletas = await query(
    `select u.alias, b.nombre, b.bicicleta_id from bicicleta b join usuario u on u.usuario_id = b.usuario_id where ${seed}`,
  );
  const suscripciones = await query(
    `select u.alias, s.estado, s.suscripcion_id from suscripcion s join usuario u on u.usuario_id = s.usuario_id where ${seed}`,
  );
  const pagos = await query(
    `select p.referencia, p.pago_id from pago p join usuario u on u.usuario_id = p.usuario_id where ${seed}`,
  );

  return {
    usuarios: toMap(usuarios, (r) => r.alias, (r) => r.usuario_id),
    bicicletas: toMap(bicicletas, (r) => `${r.alias}/${r.nombre}`, (r) => r.bicicleta_id),
    suscripciones: toMap(suscripciones, (r) => `${r.alias}:${r.estado}`, (r) => r.suscripcion_id),
    pagos: toMap(pagos, (r) => r.referencia, (r) => r.pago_id),
  };
}

/** Foto de las tablas de PostgreSQL que Mongo referencia (para verificar la sincronía). */
async function snapshot(query) {
  return {
    usuarios: await query('select usuario_id, alias from usuario'),
    bicicletas: await query('select bicicleta_id, usuario_id from bicicleta'),
    suscripciones: await query('select suscripcion_id, usuario_id from suscripcion'),
    pagos: await query('select pago_id, usuario_id from pago'),
    acciones: await query('select accion_id, entidad_afectada, entidad_id from acciones_administrador'),
  };
}

module.exports = { applyPhase, resetSeedData, assertSchema, loadRefs, snapshot };
