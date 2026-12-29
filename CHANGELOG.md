# Changelog

All notable changes. Preview-only unless stated. Production has not been changed by any entry.

## Unreleased (branch `arena/77dc14a7-pc-faster-cloudflare`)

### Changed
- Customer login accepts the existing email flow and exact phone-number lookup; the registration contract still requires email.
- `/login` resolves to the same customer account screen as `/account`.
- Admin settings expose the existing authenticated password-change form for the signed-in owner.

### Added
- `worker/migrations/0004_payment_receipts.sql`: creates the `payment_receipts` table the Worker already used (additive, re-runnable).
- Optional `Idempotency-Key` on `POST /api/v1/customer/orders` backed by `request_idempotency`. Without the header, behaviour is unchanged.
- Preview Cloudflare configs: `worker/wrangler.api.toml`, `worker/wrangler.storefront.toml`, `worker/package.json` (pinned `wrangler` 4.177.0), `worker/scripts/check-config.mjs`.
- Tests: `worker/tests/migrations.test.mjs` (4) and `worker/tests/commerce-integration.test.mjs` (7) using `worker/tests/helpers/d1-sqlite.mjs`.
- Docs: `docs/AI_DEVELOPMENT_GUIDE.md`, `docs/STORAGE.md`, `docs/RECONSTRUCTION_REPORT.md`, this file.

### Changed
- Receipt approval/rejection now claims the receipt with a conditional `UPDATE ... WHERE status='pending_review'`. Two reviewers racing on one receipt cannot both succeed.
- `POST /customer/orders` body logic moved into `placeCustomerOrder()` (verbatim) so the idempotency wrapper can release claims on definitive rejections.
- Checkout (`CartPage.tsx`) sends one `Idempotency-Key` per unchanged payload; `customerApi.createOrder` accepts it as an optional second argument.

### Fixed
- Customer receipt upload and admin review could fail with "no such table: payment_receipts".

### Known issues (not fixed here)
- `0002_commerce_extensions.sql` does not record itself in `schema_migrations`.
- `0003_demo_data_flag.sql` is not idempotent (`ALTER TABLE`).
- Admin homepage editing is still raw JSON.
- No CI deploy job; CI does not deploy Workers.
