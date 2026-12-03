'use strict';

// Validación offline de documentos contra los $jsonSchema / $expr del DDL de MongoDB,
// leyendo el propio archivo DDLciclistappNORELACIONAL.js (sin MongoDB ni drivers).
const fs = require('fs');
const vm = require('vm');

/** ObjectId simulado: se comporta como el real para tipos (_bsontype) y String(). */
class FakeOid {
  constructor(hex) {
    this.hex = hex;
  }
  toString() {
    return this.hex;
  }
}
FakeOid.prototype._bsontype = 'ObjectId';

/** Ejecuta el DDL en un sandbox con un `db` falso y captura validadores e índices. */
function loadDdl(ddlPath) {
  // `const db = db.getSiblingDB(...)` lanza ReferenceError en JavaScript (zona muerta temporal),
  // así que se quita esa línea y se entrega un `db` global ya posicionado.
  const src = fs.readFileSync(ddlPath, 'utf8').replace(/^\s*const\s+db\s*=\s*db\.getSiblingDB\([^)]*\);?\s*$/m, '');
  const validators = {};
  const indexes = [];
  const db = new Proxy({}, {
    get: (_, prop) => {
      if (prop === 'createCollection') return (name, opts) => { validators[name] = opts.validator; };
      if (prop === 'getSiblingDB') return () => db;
      return { createIndex: (keys, opts) => indexes.push({ coleccion: String(prop), keys, opts }) };
    },
  });
  vm.runInNewContext(src, { db, print: () => {} });
  return { validators, indexes };
}

function bsonTypeOf(v) {
  if (v === null) return 'null';
  if (v === undefined) return 'undefined';
  if (typeof v === 'string') return 'string';
  if (typeof v === 'boolean') return 'bool';
  if (v instanceof Date) return 'date';
  if (Array.isArray(v)) return 'array';
  // El driver de Node serializa enteros de 32 bits como int y el resto como double.
  if (typeof v === 'number') return Number.isInteger(v) && Math.abs(v) <= 2147483647 ? 'int' : 'double';
  if (v._bsontype === 'ObjectId') return 'objectId';
  return 'object';
}

function validate(schema, v, path, errs) {
  const t = bsonTypeOf(v);
  if (schema.bsonType && !Array.isArray(schema.bsonType) ? t !== schema.bsonType : schema.bsonType && !schema.bsonType.includes(t)) {
    errs.push(`${path}: tipo ${t}, se esperaba ${[].concat(schema.bsonType).join('|')}`);
    return;
  }
  if (schema.enum && !schema.enum.some((e) => e === v)) errs.push(`${path}: ${JSON.stringify(v)} no está en el enum`);
  if (t === 'string' && schema.minLength !== undefined && v.length < schema.minLength) errs.push(`${path}: longitud < ${schema.minLength}`);
  if (t === 'int' || t === 'double') {
    if (schema.minimum !== undefined && v < schema.minimum) errs.push(`${path}: ${v} < mínimo ${schema.minimum}`);
    if (schema.maximum !== undefined && v > schema.maximum) errs.push(`${path}: ${v} > máximo ${schema.maximum}`);
  }
  if (t === 'array') {
    if (schema.minItems !== undefined && v.length < schema.minItems) errs.push(`${path}: menos de ${schema.minItems} elementos`);
    if (schema.maxItems !== undefined && v.length > schema.maxItems) errs.push(`${path}: más de ${schema.maxItems} elementos`);
    if (schema.items) v.forEach((x, i) => validate(schema.items, x, `${path}[${i}]`, errs));
  }
  if (t === 'object') {
    for (const k of schema.required || []) if (!(k in v)) errs.push(`${path}.${k}: campo requerido ausente`);
    for (const [k, s] of Object.entries(schema.properties || {})) if (k in v) validate(s, v[k], `${path}.${k}`, errs);
  }
}

// Evaluador del subconjunto de operadores de $expr que usan los validadores del DDL.
const val = (x) => (x instanceof Date ? x.getTime() : x);
function evalExpr(e, doc) {
  if (typeof e === 'string') return e.startsWith('$') ? doc[e.slice(1)] : e;
  if (Array.isArray(e)) return e.map((x) => evalExpr(x, doc));
  if (e && typeof e === 'object') {
    const [op, arg] = Object.entries(e)[0];
    const a = Array.isArray(arg) ? arg.map((x) => evalExpr(x, doc)) : arg;
    switch (op) {
      case '$cond': return evalExpr(arg[0], doc) ? evalExpr(arg[1], doc) : evalExpr(arg[2], doc);
      case '$ifNull': return a[0] === undefined || a[0] === null ? a[1] : a[0];
      case '$eq': return val(a[0]) === val(a[1]);
      case '$ne': return val(a[0]) !== val(a[1]);
      case '$gte': return val(a[0]) >= val(a[1]);
      case '$and': return a.every(Boolean);
      default: throw new Error(`Operador $expr no soportado por el test: ${op}`);
    }
  }
  return e;
}

/** Devuelve la lista de errores de un documento contra el validador de su colección. */
function validateDoc(validator, doc) {
  const errs = [];
  validate(validator.$jsonSchema, doc, '$', errs);
  if (validator.$expr && !evalExpr(validator.$expr, doc)) errs.push('$expr: el documento no cumple la regla de consistencia de la colección');
  return errs;
}

module.exports = { FakeOid, loadDdl, validateDoc };
