// Test-only adapter that exposes a node:sqlite database through the subset of the
// Cloudflare D1 binding API the Worker uses: prepare/bind/first/all/run and batch().
// batch() is transactional (BEGIN/COMMIT, ROLLBACK on error), matching D1 semantics.
// It runs the REAL SQL against a REAL SQLite engine; nothing in the Worker is stubbed.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "migrations");

export function openMigratedDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  for (const file of readdirSync(migrationsDir).filter(f => f.endsWith(".sql")).sort()) {
    db.exec(readFileSync(join(migrationsDir, file), "utf8"));
  }
  return db;
}

export function d1(db) {
  const prepare = sql => {
    const stmt = db.prepare(sql);
    let values = [];
    const api = {
      bind(...v) { values = v; return api; },
      async first(column) {
        const row = stmt.get(...values);
        if (row === undefined) return null;
        return column ? (row[column] ?? null) : row;
      },
      async all() { return { results: stmt.all(...values), success: true }; },
      async run() {
        const r = stmt.run(...values);
        return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
      },
    };
    return api;
  };
  return {
    prepare,
    async batch(statements) {
      db.exec("BEGIN");
      try {
        const out = [];
        for (const s of statements) out.push(await s.run());
        db.exec("COMMIT");
        return out;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
