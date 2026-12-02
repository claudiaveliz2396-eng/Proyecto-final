#!/usr/bin/env node
'use strict';

// Un solo programa que siembra PostgreSQL y MongoDB de forma sincronizada.
try {
  process.loadEnvFile(); // .env opcional (Node >= 20.12)
} catch {
  /* sin .env: se usan las variables del entorno */
}

const { runSeed } = require('./sync');

const HELP = `Uso: node src/seed.js [opciones]

  (sin opciones)   Siembra PostgreSQL, luego MongoDB con los IDs reales de PostgreSQL,
                   completa las referencias de PostgreSQL hacia MongoDB y verifica la sincronía.
  --reset          Borra solo los datos sembrados (usuarios @seed.ciclistapp.test y documentos
                   de Mongo con _id sembrado) y vuelve a sembrar. No funciona con NODE_ENV=production.
  --verify-only    No escribe nada; solo verifica la sincronía entre ambas bases.
  --skip-verify    Siembra sin ejecutar la verificación final.
  -h, --help       Muestra esta ayuda.

Variables de entorno: DATABASE_URL (PostgreSQL), MONGO_URL (por defecto mongodb://localhost:27017)
y MONGO_DB (por defecto ciclistapp). Pueden ir en un archivo .env.`;

function parseArgs(argv) {
  const known = { '--reset': 'reset', '--verify-only': 'verifyOnly', '--skip-verify': 'skipVerify', '-h': 'help', '--help': 'help' };
  const args = {};
  for (const a of argv) {
    if (!known[a]) throw new Error(`Opción desconocida: ${a}\n\n${HELP}`);
    args[known[a]] = true;
  }
  return args;
}

const hostOf = (url) => {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname}`;
  } catch {
    return '(URL no estándar)';
  }
};

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(HELP);
    return 0;
  }

  const pgUrl = process.env.DATABASE_URL;
  const mongoUrl = process.env.MONGO_URL || 'mongodb://localhost:27017';
  const mongoDbName = process.env.MONGO_DB || 'ciclistapp';
  if (!pgUrl) throw new Error('Define DATABASE_URL (conexión a PostgreSQL), por ejemplo en un archivo .env');
  if (args.reset && process.env.NODE_ENV === 'production') {
    throw new Error('--reset está deshabilitado cuando NODE_ENV=production');
  }

  // Los drivers se cargan aquí para que --help funcione aunque aún no se haya hecho npm install.
  let Client, MongoClient, ObjectId;
  try {
    ({ Client } = require('pg'));
    ({ MongoClient, ObjectId } = require('mongodb'));
  } catch (err) {
    if (err.code === 'MODULE_NOT_FOUND') throw new Error('Faltan dependencias: ejecuta "npm install" en la carpeta de seeders');
    throw err;
  }
  const pg = new Client({ connectionString: pgUrl });
  const mongoClient = new MongoClient(mongoUrl);

  try {
    await pg.connect();
    await mongoClient.connect();
    console.log(`PostgreSQL: ${hostOf(pgUrl)}   MongoDB: ${hostOf(mongoUrl)}${mongoDbName}`);
    const { code } = await runSeed({ pg, db: mongoClient.db(mongoDbName), oid: (hex) => new ObjectId(hex), ...args });
    return code;
  } finally {
    await pg.end().catch(() => {});
    await mongoClient.close().catch(() => {});
  }
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(`✖ ${err.message}`);
    process.exit(1);
  });
