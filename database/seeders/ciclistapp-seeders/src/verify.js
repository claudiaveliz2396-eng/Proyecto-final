'use strict';

/**
 * Comprueba la integridad referencial ENTRE las dos bases (lo que ninguna FK ni $jsonSchema puede
 * garantizar) y las referencias internas de MongoDB. Es una función pura:
 *   pg    = resultado de postgres.snapshot()
 *   mongo = { coleccion: [documentos] }
 * Devuelve [{ name, ok, problems[] }].
 */
function checkConsistency({ pg, mongo }) {
  const S = String; // ObjectId -> hex (también funciona con los ObjectId simulados de los tests)
  const results = [];
  const check = (name, fn) => {
    const problems = [];
    fn((msg) => problems.push(msg));
    results.push({ name, ok: problems.length === 0, problems });
  };

  const userIds = new Set(pg.usuarios.map((u) => Number(u.usuario_id)));
  const bikes = new Set(pg.bicicletas.map((b) => `${b.bicicleta_id}:${b.usuario_id}`));
  const subs = new Set(pg.suscripciones.map((s) => `${s.suscripcion_id}:${s.usuario_id}`));
  const pagos = new Set(pg.pagos.map((p) => `${p.pago_id}:${p.usuario_id}`));

  const tramoIds = new Set();
  for (const c of mongo.ciclovias) for (const t of c.tramos || []) tramoIds.add(S(t.tramo_id));
  const ids = (docs) => new Set(docs.map((d) => S(d._id)));
  const rutaIds = ids(mongo.rutas);
  const incidenciaIds = ids(mongo.incidencias);
  const puntoIds = ids(mongo.puntos_interes);
  const ciclovia = ids(mongo.ciclovias);

  check('Mongo → PostgreSQL: todos los usuario_id existen en usuario', (bad) => {
    const refs = [];
    for (const r of mongo.rutas) {
      refs.push(['rutas.creada_por', r._id, r.creada_por]);
      for (const c of r.calificaciones || []) refs.push(['rutas.calificaciones.usuario_id', r._id, c.usuario_id]);
    }
    for (const r of mongo.recorridos) refs.push(['recorridos.usuario_id', r._id, r.usuario_id]);
    for (const i of mongo.incidencias) {
      refs.push(['incidencias.usuario_id', i._id, i.usuario_id]);
      for (const h of i.historial_estados || []) refs.push(['incidencias.historial_estados.cambiado_por', i._id, h.cambiado_por]);
    }
    for (const n of mongo.notificaciones) refs.push(['notificaciones.usuario_id', n._id, n.usuario_id]);
    for (const f of mongo.rutas_favoritas) refs.push(['rutas_favoritas.usuario_id', f._id, f.usuario_id]);
    for (const [campo, doc, uid] of refs) {
      if (!userIds.has(Number(uid))) bad(`${campo} = ${uid} no existe en PostgreSQL (documento ${S(doc)})`);
    }
  });

  check('Mongo → PostgreSQL: recorridos.bicicleta_id pertenece al mismo usuario', (bad) => {
    for (const r of mongo.recorridos) {
      if (r.bicicleta_id == null) continue;
      if (!bikes.has(`${r.bicicleta_id}:${r.usuario_id}`)) {
        bad(`recorrido ${S(r._id)}: la bicicleta ${r.bicicleta_id} no existe o no es del usuario ${r.usuario_id}`);
      }
    }
  });

  check('Mongo → PostgreSQL: notificaciones.referencia_sql_id coincide con tipo y usuario', (bad) => {
    for (const n of mongo.notificaciones) {
      const ref = n.referencia_sql_id;
      if (n.tipo === 'pago' || n.tipo === 'suscripcion') {
        const set = n.tipo === 'pago' ? pagos : subs;
        if (ref == null) bad(`notificación ${S(n._id)} (${n.tipo}) no trae referencia_sql_id`);
        else if (!set.has(`${ref}:${n.usuario_id}`)) {
          bad(`notificación ${S(n._id)}: ${n.tipo} ${ref} no existe o no es del usuario ${n.usuario_id}`);
        }
      } else if (ref != null) {
        bad(`notificación ${S(n._id)} (${n.tipo}) no debería traer referencia_sql_id`);
      }
    }
  });

  check('Mongo → Mongo: referencias entre colecciones existen', (bad) => {
    for (const r of mongo.rutas) {
      for (const t of r.tramos_secuencia || []) if (!tramoIds.has(S(t.tramo_id))) bad(`ruta ${S(r._id)}: tramo ${S(t.tramo_id)} inexistente`);
      for (const p of r.puntos_interes_secuencia || []) if (!puntoIds.has(S(p.punto_interes_id))) bad(`ruta ${S(r._id)}: punto ${S(p.punto_interes_id)} inexistente`);
    }
    for (const r of mongo.recorridos) {
      if (r.ruta_id != null && !rutaIds.has(S(r.ruta_id))) bad(`recorrido ${S(r._id)}: ruta ${S(r.ruta_id)} inexistente`);
    }
    for (const i of mongo.incidencias) {
      if (i.tramo_id != null && !tramoIds.has(S(i.tramo_id))) bad(`incidencia ${S(i._id)}: tramo ${S(i.tramo_id)} inexistente`);
    }
    for (const f of mongo.rutas_favoritas) {
      if (!rutaIds.has(S(f.ruta_id))) bad(`ruta favorita ${S(f._id)}: ruta ${S(f.ruta_id)} inexistente`);
    }
    for (const n of mongo.notificaciones) {
      const ref = n.referencia_mongo_id;
      const target = n.tipo === 'incidencia' ? incidenciaIds : n.tipo === 'ruta' ? rutaIds : null;
      if (target) {
        if (ref == null) bad(`notificación ${S(n._id)} (${n.tipo}) no trae referencia_mongo_id`);
        else if (!target.has(S(ref))) bad(`notificación ${S(n._id)}: ${n.tipo} ${S(ref)} inexistente`);
      } else if (ref != null) {
        bad(`notificación ${S(n._id)} (${n.tipo}) no debería traer referencia_mongo_id`);
      }
    }
  });

  check('Mongo: rutas favoritas apuntan a rutas públicas o propias', (bad) => {
    const rutas = new Map(mongo.rutas.map((r) => [S(r._id), r]));
    for (const f of mongo.rutas_favoritas) {
      const r = rutas.get(S(f.ruta_id));
      if (r && !r.publica && Number(r.creada_por) !== Number(f.usuario_id)) {
        bad(`usuario ${f.usuario_id} guardó la ruta privada ${S(r._id)} de otro usuario`);
      }
    }
  });

  check('Mongo: estado de la incidencia = último cambio del historial', (bad) => {
    for (const i of mongo.incidencias) {
      const h = i.historial_estados || [];
      if (h.length && h[h.length - 1].estado_nuevo !== i.estado) {
        bad(`incidencia ${S(i._id)}: estado "${i.estado}" ≠ último historial "${h[h.length - 1].estado_nuevo}"`);
      }
    }
  });

  check('PostgreSQL → Mongo/PG: acciones_administrador.entidad_id existe', (bad) => {
    const targets = { ciclovia, tramo: tramoIds, ruta: rutaIds, incidencia: incidenciaIds };
    for (const a of pg.acciones) {
      const e = a.entidad_afectada;
      if (e === 'usuario') {
        if (!userIds.has(Number(a.entidad_id))) bad(`acción ${a.accion_id}: usuario ${a.entidad_id} no existe`);
      } else if (targets[e] && !targets[e].has(String(a.entidad_id))) {
        bad(`acción ${a.accion_id}: ${e} ${a.entidad_id} no existe en MongoDB`);
      }
    }
  });

  return results;
}

function formatReport(results) {
  const lines = [];
  for (const r of results) {
    lines.push(`${r.ok ? '✔' : '✖'} ${r.name}`);
    for (const p of r.problems.slice(0, 10)) lines.push(`    - ${p}`);
    if (r.problems.length > 10) lines.push(`    … y ${r.problems.length - 10} más`);
  }
  return lines.join('\n');
}

module.exports = { checkConsistency, formatReport };
