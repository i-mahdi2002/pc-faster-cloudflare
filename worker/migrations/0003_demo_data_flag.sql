-- Migration 0003: flag seeded preview records without changing Production business data.
ALTER TABLE products ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_products_demo_status ON products(is_demo,status);
INSERT OR IGNORE INTO schema_migrations(migration) VALUES('0003_demo_data_flag');
