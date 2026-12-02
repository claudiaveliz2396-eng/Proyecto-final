'use strict';

// Adaptador con la misma interfaz mínima que el cliente `pg` (query(sql, params) -> { rows }),
// pero hablando con PostgreSQL real a través de una sesión persistente de `psql`.
// Una sola sesión = BEGIN / COMMIT / ROLLBACK funcionan igual que con el driver.
const { spawn } = require('child_process');

const quote = (s) => `'${String(s).replace(/'/g, "''")}'`;
const literal = (v) => {
  if (Array.isArray(v)) return quote(`{${v.map((x) => `"${String(x).replace(/(["\\])/g, '\\$1')}"`).join(',')}}`);
  if (typeof v === 'number') return String(v);
  return quote(v);
};

class PsqlClient {
  constructor({ socketDir, port, database, user = 'postgres' }) {
    this.opts = { socketDir, port, database, user };
    this.buf = '';
    this.waiting = null;
    this.n = 0;
  }

  async connect() {
    const { socketDir, port, database, user } = this.opts;
    // sh + 2>&1: stdout y stderr comparten una tubería, así los errores llegan en orden.
    this.proc = spawn('sh', ['-c', `exec psql -h "$1" -p "$2" -U "$3" -d "$4" -X -q -A -t -v ON_ERROR_STOP=0 2>&1`, 'sh', socketDir, String(port), user, database]);
    this.proc.stdout.on('data', (d) => {
      this.buf += d.toString();
      this._flush();
    });
    await this._send(`set client_min_messages = warning;`);
  }

  _flush() {
    if (!this.waiting) return;
    const marker = `__END_${this.waiting.id}__\n`;
    const i = this.buf.indexOf(marker);
    if (i === -1) return;
    const out = this.buf.slice(0, i);
    this.buf = this.buf.slice(i + marker.length);
    const { resolve } = this.waiting;
    this.waiting = null;
    resolve(out);
  }

  _send(sql) {
    return new Promise((resolve) => {
      const id = ++this.n;
      this.waiting = { id, resolve };
      this.proc.stdin.write(`${sql}\n;\n\\echo __END_${id}__\n`);
    });
  }

  async query(sql, params = []) {
    const text = params.reduce((s, v, i) => s.replaceAll(`$${i + 1}`, literal(v)), sql);
    const isSelect = /^\s*(select|with)\b/i.test(text);
    // jsonb_agg (no json_agg): su texto va en una sola línea y conserva los tipos (int, bool, null).
    const out = await this._send(isSelect ? `select coalesce(jsonb_agg(q), '[]'::jsonb) from (${text.replace(/;\s*$/, '')}) q` : text);
    const err = out.match(/ERROR:\s+([^\n]*)/);
    if (err) throw new Error(err[1].trim());
    if (!isSelect) return { rows: [] };
    return { rows: JSON.parse(out.trim()) };
  }

  async end() {
    this.proc.stdin.end();
    await new Promise((r) => this.proc.on('close', r));
  }
}

module.exports = { PsqlClient };
