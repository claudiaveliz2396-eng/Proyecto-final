'use strict';

const { buildMongoDataset } = require('./dataset');
const pgLayer = require('./postgres');
const mongoLayer = require('./mongo');
const { checkConsistency, formatReport } = require('./verify');

/**
 * Orquestación única de las dos bases. No conoce los drivers: recibe
 *   pg  : { query(sql, params) -> { rows } }   (cliente `pg`, o el adaptador de los tests)
 *   db  : objeto Db de MongoDB                 (o el simulado de los tests)
 *   oid : (hex) => ObjectId
 *
 * Orden (es lo que garantiza la sincronía):
 *   1. PostgreSQL "core"  -> genera los IDs SERIAL (usuario, bicicleta, suscripcion, pago).
 *   2. MongoDB            -> guarda esos IDs como referencias lógicas y usa _id deterministas.
 *   3. PostgreSQL "post"  -> acciones_administrador guarda los _id de Mongo (mismos hashes).
 *   4. Verificación       -> comprueba las referencias cruzadas que ninguna FK puede garantizar.
 */
async function runSeed({ pg, db, oid, reset = false, verifyOnly = false, skipVerify = false, log = console.log }) {
  const query = async (sql) => (await pg.query(sql)).rows;

  await pgLayer.assertSchema(pg);
  await mongoLayer.assertCollections(db);

  if (!verifyOnly) {
    if (reset) {
      // Mongo primero: sus _id son deterministas, así que se puede borrar sin depender de PostgreSQL.
      const current = await pgLayer.loadRefs(query);
      const removed = await mongoLayer.deleteSeeded(db, buildMongoDataset({ refs: current, oid, lenient: true }));
      await pgLayer.resetSeedData(pg);
      log(`↺ Reset: ${removed} documentos de MongoDB y los datos sembrados de PostgreSQL eliminados`);
    }

    await pgLayer.applyPhase(pg, 'core');
    log('✔ PostgreSQL: catálogos, usuarios, suscripciones, pagos, bicicletas y administración');

    const refs = await pgLayer.loadRefs(query);
    const summary = await mongoLayer.upsertAll(db, buildMongoDataset({ refs, oid }));
    log(`✔ MongoDB (con los IDs de PostgreSQL): ${Object.entries(summary).map(([k, n]) => `${k} ${n}`).join(', ')}`);

    await pgLayer.applyPhase(pg, 'post');
    log('✔ PostgreSQL: acciones_administrador (referencias hacia MongoDB)');
  }

  if (skipVerify) return { code: 0, results: [] };

  const results = checkConsistency({ pg: await pgLayer.snapshot(query), mongo: await mongoLayer.fetchAll(db) });
  log(`\nVerificación de sincronía entre bases:\n${formatReport(results)}`);
  const failed = results.filter((r) => !r.ok).length;
  log(failed ? `\n✖ ${failed} verificación(es) fallaron` : '\n✔ Ambas bases están sincronizadas');
  return { code: failed ? 1 : 0, results };
}

module.exports = { runSeed };
