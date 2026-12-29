-- Migration 0004: manual payment receipts.
-- Additive only: creates the table that worker/src/index.js already reads and writes
-- (customer upload, admin review). No existing table, row or column is changed.
--
-- receipt_base64 stores the validated image inline (max 512 KiB after decoding).
-- Moving files to R2 is a later, separately approved migration; see docs/STORAGE.md.
CREATE TABLE IF NOT EXISTS payment_receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  payment_id INTEGER REFERENCES payments(id) ON DELETE SET NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL CHECK(content_type IN ('image/jpeg','image/png','image/webp')),
  file_size INTEGER NOT NULL CHECK(file_size > 0 AND file_size <= 524288),
  receipt_base64 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review','approved','rejected')),
  review_note TEXT,
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_payment_receipts_order ON payment_receipts(order_id,id);
CREATE INDEX IF NOT EXISTS idx_payment_receipts_status ON payment_receipts(status,created_at);
INSERT OR IGNORE INTO schema_migrations(migration) VALUES('0004_payment_receipts');
