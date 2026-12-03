'use strict';

// Prueba de extremo a extremo del programa único: PostgreSQL REAL (vía psql) + MongoDB en memoria
// que aplica los validadores del DDL real. Ejecuta el mismo runSeed() que src/seed.js.
//
// Variables: PG_SOCKET_DIR (o host), PG_PORT, PG_USER, DDL_SQL, DDL_MONGO.
//   node test/psql-integration.js
const path = require('path');
const assert = require('assert');
const { execFileSync } = require('child_process');
const { PsqlClient } = require('./lib/psql-client');
const { FakeDb } = require('./lib/fake-mongo');
const { FakeOid, loadDdl } = require('./lib/schema');
const { runSeed } = require('../src/sync');

const cfg = {
  socketDir: process.env.PG_SOCKET_DIR || '/var/run/postgresql',
  port: process.env.PG_PORT || '5432',
  user: process.env.PG_USER || 'postgres',
};
const databaseDir = path.join(__dirname, '..', '..', '..');
const DDL_SQL = process.env.DDL_SQL || path.join(databaseDir, 'postgresql', 'DDLciclistapp.sql');
const DDL_MONGO = process.env.DDL_MONGO || path.join(databaseDir, 'mongodb', 'DDLciclistappNORELACIONAL.js');
const DB = 'ciclistapp_seedtest';

const psql = (db, ...args) =>
  execFileSync('psql', ['-h', cfg.socketDir, '-p', cfg.port, '-U', cfg.user, '-d', db, '-X', '-q', '-v', 'ON_ERROR_STOP=1', ...args], { encoding: 'utf8' });

const oid = (hex) => new FakeOid(hex);
const quiet = () => {};
let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`✔ ${name}`);
  } catch (err) {
    console.log(`✖ ${name}\n    ${err.message.split('\n').join('\n    ')}`);
    process.exitCode = 1;
  }
}

async function main() {
  psql('postgres', '-c', `drop database if exists ${DB}`, '-c', `create database ${DB}`);
  psql(DB, '-f', DDL_SQL);
  const pg = new PsqlClient({ ...cfg, database: DB });
  await pg.connect();
  const { validators } = loadDdl(DDL_MONGO);
  const mongo = new FakeDb(validators);
  const run = (opts = {}) => runSeed({ pg, db: mongo, oid, log: quiet, ...opts });
  const rows = async (sql) => (await pg.query(sql)).rows;
  const count = async (t) => (await rows(`select count(*)::int n from ${t}`))[0].n;
  const mongoTotal = () => [...mongo.data.values()].reduce((s, m) => s + m.size, 0);

  await test('Sin el DDL de PostgreSQL el programa se detiene con un mensaje claro', async () => {
    psql('postgres', '-c', `drop database if exists ${DB}_vacia`, '-c', `create database ${DB}_vacia`);
    const vacio = new PsqlClient({ ...cfg, database: `${DB}_vacia` });
    await vacio.connect();
    try {
      await assert.rejects(runSeed({ pg: vacio, db: mongo, oid, log: quiet }), /Faltan tablas en PostgreSQL/);
    } finally {
      await vacio.end(); // siempre cierra la sesión, aunque la aserción falle
      psql('postgres', '-c', `drop database ${DB}_vacia`);
    }
  });

  await test('Sin las colecciones de MongoDB el programa se detiene (no crea colecciones sin validador)', async () => {
    const sinColecciones = new FakeDb(validators, ['ciclovias']);
    await assert.rejects(runSeed({ pg, db: sinColecciones, oid, log: quiet }), /Faltan colecciones en MongoDB/);
  });

  await test('Primera corrida: siembra ambas bases y todas las verificaciones de sincronía pasan', async () => {
    const { code, results } = await run();
    assert.strictEqual(code, 0, JSON.stringify(results.filter((r) => !r.ok)));
    assert.strictEqual(results.length, 7);
    assert.strictEqual(await count('usuario'), 5);
    assert.strictEqual(await count('pago'), 5);
    assert.strictEqual(await count('acciones_administrador'), 6);
    assert.strictEqual(mongoTotal(), 3 + 8 + 4 + 5 + 5 + 9 + 4);
  });

  await test('Los IDs de PostgreSQL guardados en Mongo coinciden con las filas reales', async () => {
    const ana = (await rows(`select usuario_id from usuario where alias='ana_bici'`))[0].usuario_id;
    const bici = (await rows(`select bicicleta_id from bicicleta where nombre='Eléctrica'`))[0].bicicleta_id;
    const rec = [...mongo.data.get('recorridos').values()].find((r) => r.bicicleta_id === bici);
    assert.strictEqual(rec.usuario_id, ana);
    const pagoRechazado = (await rows(`select pago_id from pago where referencia='SEED-PAGO-0003'`))[0].pago_id;
    const noti = [...mongo.data.get('notificaciones').values()].find((n) => n.tipo === 'pago' && n.referencia_sql_id === pagoRechazado);
    assert(noti, 'la notificación de pago rechazado debe apuntar al pago_id real');
  });

  await test('Los entidad_id de acciones_administrador existen como _id en MongoDB', async () => {
    const acciones = await rows(`select entidad_afectada e, entidad_id i from acciones_administrador where entidad_afectada <> 'usuario'`);
    const col = { ciclovia: 'ciclovias', ruta: 'rutas', incidencia: 'incidencias' };
    for (const a of acciones) {
      if (a.e === 'tramo') {
        const ok = [...mongo.data.get('ciclovias').values()].some((c) => c.tramos.some((t) => String(t.tramo_id) === a.i));
        assert(ok, `tramo ${a.i} no existe en Mongo`);
      } else {
        assert(mongo.data.get(col[a.e]).has(a.i), `${a.e} ${a.i} no existe en Mongo`);
      }
    }
  });

  await test('Segunda corrida: idempotente (mismos conteos, sin duplicados en ninguna base)', async () => {
    const antes = { pg: [await count('usuario'), await count('pago'), await count('bicicleta'), await count('acciones_administrador'), await count('configuracion_sistema')], m: mongoTotal() };
    const { code } = await run();
    assert.strictEqual(code, 0);
    const despues = { pg: [await count('usuario'), await count('pago'), await count('bicicleta'), await count('acciones_administrador'), await count('configuracion_sistema')], m: mongoTotal() };
    assert.deepStrictEqual(despues, antes);
  });

  await test('--reset conserva los datos reales y deja ambas bases sincronizadas con IDs nuevos', async () => {
    // Datos "reales" que el reset no debe tocar: un usuario en PostgreSQL y un documento en Mongo.
    await pg.query(`insert into usuario (correo, password_hash, nombre, alias) values ('real@empresa.mx','x','Usuario Real','real_user')`);
    const real = (await rows(`select usuario_id from usuario where alias='real_user'`))[0].usuario_id;
    await mongo.collection('notificaciones').insertOne({
      _id: oid('aaaaaaaaaaaaaaaaaaaaaaaa'), usuario_id: real, referencia_mongo_id: null, referencia_sql_id: null,
      tipo: 'sistema', titulo: 'Hola', mensaje: 'Notificación real', leida: false, creada_en: new Date(), leida_en: null,
    });
    const idAnterior = (await rows(`select usuario_id from usuario where alias='ana_bici'`))[0].usuario_id;

    const { code } = await run({ reset: true });
    assert.strictEqual(code, 0);
    assert.strictEqual(await count('usuario'), 6, 'el usuario real debe seguir ahí');
    assert(mongo.data.get('notificaciones').has('aaaaaaaaaaaaaaaaaaaaaaaa'), 'el documento real debe seguir en Mongo');
    assert.strictEqual(mongoTotal(), 3 + 8 + 4 + 5 + 5 + 9 + 4 + 1, 'no deben quedar documentos huérfanos ni duplicados');
    const idNuevo = (await rows(`select usuario_id from usuario where alias='ana_bici'`))[0].usuario_id;
    assert.notStrictEqual(idNuevo, idAnterior, 'los SERIAL avanzaron: Mongo debe haberse regenerado con los nuevos');
    const rutaAna = [...mongo.data.get('rutas').values()].find((r) => r.nombre === 'Mi ruta al trabajo');
    assert.strictEqual(rutaAna.creada_por, idNuevo);
  });

  await test('--verify-only detecta una desincronización (bicicleta de otro usuario en un recorrido)', async () => {
    const otraBici = (await rows(`select bicicleta_id from bicicleta where nombre='Híbrida'`))[0].bicicleta_id;
    const rec = [...mongo.data.get('recorridos').values()][0];
    const original = rec.bicicleta_id;
    rec.bicicleta_id = otraBici;
    const { code, results } = await run({ verifyOnly: true });
    assert.strictEqual(code, 1);
    assert(results.some((r) => !r.ok && /bicicleta_id/.test(r.name)));
    rec.bicicleta_id = original;
    assert.strictEqual((await run({ verifyOnly: true })).code, 0);
  });

  await test('--verify-only detecta una acción administrativa que apunta a un documento inexistente', async () => {
    mongo.data.get('incidencias').clear();
    const { code, results } = await run({ verifyOnly: true });
    assert.strictEqual(code, 1);
    assert(results.some((r) => !r.ok && /acciones_administrador/.test(r.name)));
    await run(); // restaura
  });

  await test('Los validadores del DDL rechazan documentos inválidos (la prueba no es vacía)', async () => {
    const malo = { _id: oid('bbbbbbbbbbbbbbbbbbbbbbbb'), usuario_id: 1, tipo: 'sistema', titulo: 'x', mensaje: 'y', leida: true, creada_en: new Date(), leida_en: null };
    await assert.rejects(mongo.collection('notificaciones').insertOne(malo), /failed validation/); // leida sin leida_en
    const malaRuta = { ...[...mongo.data.get('rutas').values()][0], _id: oid('cccccccccccccccccccccccc'), dificultad: 'extrema' };
    await assert.rejects(mongo.collection('rutas').insertOne(malaRuta), /failed validation/);
  });

  await test('Un fallo a mitad del seed de PostgreSQL revierte TODA la fase (nada queda a medias)', async () => {
    // Tras el reset no quedan usuarios sembrados. Con esta restricción, 04_bicicletas.sql falla
    // DESPUÉS de que 01, 02 y 03 ya insertaron usuarios, suscripciones y pagos en la transacción.
    await pg.query(`alter table bicicleta add constraint chk_prueba check (nombre <> 'Híbrida') not valid`);
    const seeded = `select count(*)::int n from usuario where correo like '%@seed.ciclistapp.test'`;
    try {
      await assert.rejects(run({ reset: true }), /04_bicicletas\.sql.*chk_prueba/s);
      assert.strictEqual((await rows(seeded))[0].n, 0, 'los usuarios de 02_usuarios.sql debieron revertirse');
      assert.strictEqual(await count('pago'), 0, 'los pagos de 03 debieron revertirse');
      assert.strictEqual(await count('usuario'), 1, 'solo debe quedar el usuario real');
    } finally {
      await pg.query(`alter table bicicleta drop constraint chk_prueba`);
    }
    assert.strictEqual((await run()).code, 0, 'sin la restricción, el seed vuelve a dejar todo sincronizado');
    assert.strictEqual(await count('usuario'), 6);
  });

  await pg.end();
  psql('postgres', '-c', `drop database ${DB}`);
  console.log(process.exitCode ? '\n✖ Hubo pruebas fallidas' : `\n✔ ${passed} pruebas de integración correctas`);
}

main()
  .then(() => process.exit(process.exitCode || 0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
