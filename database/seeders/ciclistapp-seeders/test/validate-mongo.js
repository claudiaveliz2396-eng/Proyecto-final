'use strict';

// Valida TODOS los documentos que se van a sembrar contra los $jsonSchema/$expr de
// DDLciclistappNORELACIONAL.js (sin necesitar MongoDB) y revisa unicidad e índices.
// Uso: node test/validate-mongo.js [ruta/al/DDLciclistappNORELACIONAL.js]
const path = require('path');
const assert = require('assert');
const { FakeOid, loadDdl, validateDoc } = require('./lib/schema');
const { buildMongoDataset } = require('../src/dataset');
const { checkConsistency } = require('../src/verify');
const { MONGO_COLLECTIONS } = require('../src/constants');

const ddlPath = process.argv[2] || path.join(__dirname, '..', '..', '..', 'mongodb', 'DDLciclistappNORELACIONAL.js');
const { validators, indexes } = loadDdl(ddlPath);

// IDs ficticios de PostgreSQL con la misma forma que devuelve loadRefs().
const refs = {
  usuarios: { admin: 1, ana_bici: 2, luis_ruta: 3, sofia_mtb: 4, carlos_urbano: 5 },
  bicicletas: {
    'ana_bici/Urbana diaria': 1, 'ana_bici/Eléctrica': 2, 'luis_ruta/Ruta fin de semana': 3,
    'sofia_mtb/MTB Trail': 4, 'sofia_mtb/Plegable de viaje': 5, 'carlos_urbano/Híbrida': 6,
  },
  suscripciones: { 'luis_ruta:pendiente': 4, 'sofia_mtb:cancelada': 5 },
  pagos: { 'SEED-PAGO-0001': 1, 'SEED-PAGO-0003': 3 },
};
const dataset = buildMongoDataset({ refs, oid: (h) => new FakeOid(h) });

let fallos = 0;
for (const name of MONGO_COLLECTIONS) {
  assert(validators[name], `El DDL no define un validador para "${name}"`);
  for (const doc of dataset[name]) {
    const errs = validateDoc(validators[name], doc);
    if (errs.length) {
      fallos++;
      console.log(`✖ ${name} ${doc._id}:\n    ${errs.join('\n    ')}`);
    }
  }
  console.log(`${dataset[name].every((d) => !validateDoc(validators[name], d).length) ? '✔' : '✖'} ${name}: ${dataset[name].length} documentos cumplen el validador del DDL`);
}

// _id únicos dentro de cada colección (upsert por _id).
for (const name of MONGO_COLLECTIONS) {
  const ids = dataset[name].map((d) => String(d._id));
  assert.strictEqual(new Set(ids).size, ids.length, `_id duplicados en ${name}`);
}
// Índice único de rutas_favoritas (usuario_id, ruta_id).
const idxUnico = indexes.find((i) => i.coleccion === 'rutas_favoritas' && i.opts?.unique);
assert(idxUnico, 'El DDL debería definir el índice único de rutas_favoritas');
const pares = dataset.rutas_favoritas.map((f) => `${f.usuario_id}:${f.ruta_id}`);
assert.strictEqual(new Set(pares).size, pares.length, 'Hay rutas favoritas repetidas (violaría el índice único)');
console.log('✔ _id únicos y sin violar el índice único de rutas_favoritas');

// Determinismo: dos construcciones producen exactamente los mismos documentos.
const otra = buildMongoDataset({ refs, oid: (h) => new FakeOid(h) });
assert.deepStrictEqual(JSON.parse(JSON.stringify(otra)), JSON.parse(JSON.stringify(dataset)));
console.log('✔ El dataset es determinista (mismos _id y datos en cada corrida)');

// Consistencia entre colecciones y hacia PostgreSQL, con una foto simulada coherente con refs.
const pg = {
  usuarios: Object.entries(refs.usuarios).map(([alias, usuario_id]) => ({ alias, usuario_id })),
  bicicletas: [
    [1, 2], [2, 2], [3, 3], [4, 4], [5, 4], [6, 5],
  ].map(([bicicleta_id, usuario_id]) => ({ bicicleta_id, usuario_id })),
  suscripciones: [{ suscripcion_id: 4, usuario_id: 3 }, { suscripcion_id: 5, usuario_id: 4 }],
  pagos: [{ pago_id: 1, usuario_id: 2 }, { pago_id: 3, usuario_id: 3 }],
  acciones: [],
};
for (const r of checkConsistency({ pg, mongo: dataset })) {
  console.log(`${r.ok ? '✔' : '✖'} ${r.name}`);
  r.problems.forEach((p) => console.log(`    - ${p}`));
  if (!r.ok) fallos++;
}

if (fallos) {
  console.error(`\n✖ ${fallos} problema(s)`);
  process.exit(1);
}
console.log('\n✔ Todos los documentos de MongoDB son válidos contra el DDL');
