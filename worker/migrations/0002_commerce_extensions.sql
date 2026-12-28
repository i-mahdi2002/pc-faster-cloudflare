-- Migration 0002: commerce extensions.
-- Adds server-managed warranty options and idempotency metadata for retry-safe order APIs.
CREATE TABLE IF NOT EXISTS product_warranties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  label TEXT NOT NULL,
  months INTEGER NOT NULL DEFAULT 0,
  price_delta_toman INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(product_id,code)
);
CREATE INDEX IF NOT EXISTS idx_product_warranties_active ON product_warranties(product_id,is_active);

CREATE TABLE IF NOT EXISTS request_idempotency (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(user_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_orders_customer_status ON orders(user_id,status);
