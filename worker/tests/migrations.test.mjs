// Real-database migration tests. These run the SQL files against an in-memory
// SQLite engine (node:sqlite), not against a mock. They prove that the schema
// the Worker queries actually exists after migrations are applied in order.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, "..", "migrations");
const read = name => readFileSync(join(migrationsDir, name), "utf8");

function openDb() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  return db;
}

test("migrations 0001-0004 apply in order on an empty database", () => {
  const db = openDb();
  for (const f of ["0001_initial.sql", "0002_commerce_extensions.sql", "0003_demo_data_flag.sql", "0004_payment_receipts.sql"]) {
    db.exec(read(f));
  }
  const cols = db.prepare("PRAGMA table_info(payment_receipts)").all().map(c => c.name);
  for (const expected of ["id", "order_id", "payment_id", "user_id", "file_name", "content_type", "file_size", "receipt_base64", "status", "review_note", "reviewed_by", "reviewed_at", "created_at"]) {
    assert.ok(cols.includes(expected), `payment_receipts.${expected} missing`);
  }
  const applied = db.prepare("SELECT migration FROM schema_migrations ORDER BY id").all().map(r => r.migration);
  assert.ok(applied.includes("0004_payment_receipts"));
});

test("migration 0004 is additive: pre-existing rows survive and it is re-runnable", () => {
  const db = openDb();
  db.exec(read("0001_initial.sql"));
  db.exec(read("0002_commerce_extensions.sql"));
  db.exec(read("0003_demo_data_flag.sql"));
  db.exec("INSERT INTO users(name,email,password_hash) VALUES('Customer','c@example.com','x');");
  db.exec("INSERT INTO orders(order_number,user_id,customer_name,customer_phone,subtotal_toman,total_toman,shipping_snapshot_json) VALUES('PCF-1',1,'Customer','0912',100,100,'{}');");
  const before = db.prepare("SELECT COUNT(*) AS n FROM orders").get().n;

  db.exec(read("0004_payment_receipts.sql"));
  db.exec(read("0004_payment_receipts.sql")); // second run must not fail

  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM orders").get().n, before);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM payment_receipts").get().n, 0);
});

test("the Worker's receipt INSERT, review UPDATE and CHECK constraints work on the real schema", () => {
  const db = openDb();
  for (const f of ["0001_initial.sql", "0002_commerce_extensions.sql", "0003_demo_data_flag.sql", "0004_payment_receipts.sql"]) {
    db.exec(read(f));
  }
  db.exec("INSERT INTO users(id,name,email,password_hash) VALUES(1,'Customer','c@example.com','x');");
  db.exec("INSERT INTO orders(id,order_number,user_id,customer_name,customer_phone,subtotal_toman,total_toman,shipping_snapshot_json) VALUES(1,'PCF-1',1,'Customer','0912',100,100,'{}');");
  db.exec("INSERT INTO payments(id,order_id,gateway,status,amount_toman) VALUES(1,1,'manual_receipt','pending',100);");

  // Exact statement shape used by POST /customer/orders/{id}/receipt.
  const insert = db.prepare("INSERT INTO payment_receipts(order_id,payment_id,user_id,file_name,content_type,file_size,receipt_base64,status) VALUES(?,?,?,?,?,?,?,'pending_review')");
  const saved = insert.run(1, 1, 1, "receipt.png", "image/png", 10, "iVBORw0KGgo=");
  assert.ok(Number(saved.lastInsertRowid) > 0);

  // Exact statement shape used by the admin approve/reject path.
  db.prepare("UPDATE payment_receipts SET status='approved',review_note=?,reviewed_by=?,reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run("ok", 1, saved.lastInsertRowid);
  const row = db.prepare("SELECT status,review_note,reviewed_by,reviewed_at FROM payment_receipts WHERE id=?").get(saved.lastInsertRowid);
  assert.equal(row.status, "approved");
  assert.equal(row.reviewed_by, 1);
  assert.ok(row.reviewed_at);

  // Constraints reject unsupported types and oversize files.
  assert.throws(() => insert.run(1, 1, 1, "x.gif", "image/gif", 10, "AAAA"));
  assert.throws(() => insert.run(1, 1, 1, "x.png", "image/png", 524289, "AAAA"));
  assert.throws(() => insert.run(1, 1, 1, "x.png", "image/png", 0, "AAAA"));
});

test("deleting an order cascades its receipts (no orphan files)", () => {
  const db = openDb();
  for (const f of ["0001_initial.sql", "0002_commerce_extensions.sql", "0003_demo_data_flag.sql", "0004_payment_receipts.sql"]) {
    db.exec(read(f));
  }
  db.exec("INSERT INTO users(id,name,email,password_hash) VALUES(1,'C','c@example.com','x');");
  db.exec("INSERT INTO orders(id,order_number,user_id,customer_name,customer_phone,subtotal_toman,total_toman,shipping_snapshot_json) VALUES(1,'PCF-1',1,'C','0912',1,1,'{}');");
  db.exec("INSERT INTO payment_receipts(order_id,user_id,file_name,content_type,file_size,receipt_base64) VALUES(1,1,'a.png','image/png',3,'AAAA');");
  db.exec("DELETE FROM orders WHERE id=1;");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM payment_receipts").get().n, 0);
});
