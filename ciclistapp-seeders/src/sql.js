'use strict';

const fs = require('fs');
const path = require('path');
const { idHex } = require('./ids');

const ROOT = path.join(__dirname, '..', 'seeds', 'postgres');

/** Sustituye {{id:clave}} por el ObjectId determinista de esa clave. */
function renderSql(text) {
  return text.replace(/\{\{id:([a-z0-9_.]+)\}\}/g, (_, key) => idHex(key));
}

/** Archivos .sql de una fase ('core' o 'post') en orden alfabético, ya renderizados. */
function seedFiles(phase) {
  const dir = path.join(ROOT, phase);
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => ({ name: `${phase}/${f}`, sql: renderSql(fs.readFileSync(path.join(dir, f), 'utf8')) }));
}

function resetSteps() {
  return [{ name: 'reset.sql', sql: renderSql(fs.readFileSync(path.join(ROOT, 'reset.sql'), 'utf8')) }];
}

module.exports = { renderSql, seedFiles, resetSteps };
