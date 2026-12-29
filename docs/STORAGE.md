# File storage: payment receipts and product images

## Current state (implemented)

- Customer payment receipts are validated in the Worker (JPG/PNG/WebP only, decoded size ≤ 512 KiB, file signature must match the declared type, file name sanitised) and stored inline in D1 table `payment_receipts.receipt_base64` (migration `0004_payment_receipts.sql`).
- Images are served through `GET /api/v1/customer/orders/{id}/receipt` (owner only, `Cache-Control: private, no-store`) and `GET /api/v1/admin/orders/{id}/receipts/{rid}/file` (permission `payments.manage`).
- Product images are stored as **paths** only (`product_images.path`). No upload path exists yet.

## Limits of the D1 approach

- D1 row size and database size limits make inline files a poor fit beyond receipts. Every receipt also increases database backup and export size.
- Base64 adds about 33% overhead.

## Planned: Cloudflare R2 (NOT built yet, requires owner approval)

R2 creates a billable bucket, so it is not added to `wrangler.api.toml` yet. Planned design:

1. Owner creates a **Preview-only** bucket, e.g. `pc-faster-receipts-preview` (private, no public access).
2. Add to `wrangler.api.toml` under `[env.preview]`:
   ```toml
   [[env.preview.r2_buckets]]
   binding = "RECEIPTS"
   bucket_name = "pc-faster-receipts-preview"
   ```
3. Additive migration `0005_receipt_storage.sql` adds `storage_key TEXT` to `payment_receipts`. `receipt_base64` stays until every row is migrated and verified. No data is deleted by the migration.
4. Upload writes the object to `RECEIPTS` under a server-generated key (`receipts/{order_id}/{random}.{ext}`) and stores `storage_key`. Reads prefer `storage_key` and fall back to `receipt_base64`, so old rows keep working.
5. A one-off, resumable backfill copies existing base64 rows to R2 and verifies the byte length. It runs on Preview first and is only run on Production after owner approval.

Until approval, keep receipts in D1 and do not add any R2 binding.

## Product images (planned)

Admin uploads go through the same validation as receipts (type sniffing, size cap, server-generated key) into a separate R2 bucket with a public read route on a Preview-only hostname. Not started.
