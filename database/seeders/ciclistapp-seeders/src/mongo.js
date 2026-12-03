'use strict';

const { MONGO_COLLECTIONS } = require('./constants');

/**
 * Los validadores $jsonSchema viven en DDLciclistappNORELACIONAL.js. Si la colección no existe,
 * insertar la crearía SIN validador, así que se exige que el DDL se haya ejecutado antes.
 */
async function assertCollections(db) {
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  const missing = MONGO_COLLECTIONS.filter((c) => !existing.has(c));
  if (missing.length) {
    throw new Error(
      `Faltan colecciones en MongoDB (¿ejecutaste DDLciclistappNORELACIONAL.js?): ${missing.join(', ')}`,
    );
  }
}

/** Upsert por _id determinista: repetir el seed reemplaza los mismos documentos, no los duplica. */
async function upsertAll(db, dataset) {
  const summary = {};
  for (const name of MONGO_COLLECTIONS) {
    const docs = dataset[name] || [];
    if (!docs.length) continue;
    const ops = docs.map((doc) => ({
      replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true },
    }));
    try {
      await db.collection(name).bulkWrite(ops, { ordered: true });
    } catch (err) {
      const detail = err.writeErrors?.[0]?.errmsg || err.message;
      throw new Error(`MongoDB rechazó documentos de "${name}": ${detail}`);
    }
    summary[name] = docs.length;
  }
  return summary;
}

/** Borra solo los documentos sembrados (por _id), nunca la colección completa. */
async function deleteSeeded(db, dataset) {
  let total = 0;
  for (const name of MONGO_COLLECTIONS) {
    const ids = (dataset[name] || []).map((d) => d._id);
    if (!ids.length) continue;
    const res = await db.collection(name).deleteMany({ _id: { $in: ids } });
    total += res.deletedCount;
  }
  return total;
}

async function fetchAll(db) {
  const out = {};
  for (const name of MONGO_COLLECTIONS) out[name] = await db.collection(name).find({}).toArray();
  return out;
}

module.exports = { assertCollections, upsertAll, deleteSeeded, fetchAll };
