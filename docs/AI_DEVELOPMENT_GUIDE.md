# AI and new-developer guide: PC FASTER on Cloudflare

Read this file completely before changing code. It is the operating manual for this repository. When this guide and older documents disagree, this guide and the code win, and the older document must be corrected.

## 1. Non-negotiable rules

1. **Frontend is a contract, not a rewrite.** Do not change design, colours, RTL, page structure, components or UX without a documented defect and a minimal change. `frontend/src/lib/api/client.ts` lists every endpoint the UI calls; those paths and response fields are the API contract.
2. **Production is off-limits.** No config, deploy, migration, DNS or secret change targets Production. Production names must not appear in new Preview config.
3. **No destructive data operations.** No `DROP`, `TRUNCATE`, row deletes on business tables, or data resets. Migrations are additive (`CREATE ... IF NOT EXISTS`, nullable/default columns). Anything else needs explicit owner approval first.
4. **No secrets in Git.** No tokens, passwords, database IDs you were not given, or account identifiers in code or docs. Use `wrangler secret put` for secrets.
5. **Do not delete features or files** without a dependency review. `backend/` and `backend-source/` (legacy Laravel) and `worker/source-snapshot/` are kept until the owner decides otherwise.
6. **Backward-compatible APIs.** Existing request/response shapes keep working. New behaviour is opt-in (for example the optional `Idempotency-Key` header).
7. **No mocks as shipped behaviour.** Test doubles are allowed in tests only. Do not return fake data from production code paths, and do not ship display-only endpoints.
8. **Tests must not be weakened to go green.** If a test fails, fix the code or record the failure honestly.
9. **Every change is documented, tested and reversible.** Use small commits with clear messages.
10. **Stop and ask** before: publishing to Production; deleting or altering data or tables; changing a domain or a live service; creating billable Cloudflare resources (for example R2 buckets); or any incompatible API change.

## 2. Architecture

```
Browser (React SPA, same origin)
   │  /              → storefront gateway (static assets)
   │  /api/*, /sanctum/* → service binding API
   ▼
Storefront Worker  (worker/src/storefront-gateway.js)
   ├─ ASSETS  → frontend/dist (Workers Static Assets, SPA fallback, security headers, CSP)
   └─ API     → service binding ──► API Worker (worker/src/index.js)
                                       └─ DB → Cloudflare D1 (SQLite)
```

- **Storefront Worker**: serves the built SPA, adds security headers, forwards `/api` and `/sanctum` to the API Worker, and answers `/healthz` and `/favicon`.
- **API Worker**: one file, `worker/src/index.js`. Handles sessions, CSRF, RBAC, catalogue, cart-free checkout, orders, receipts, admin, customer account, settings and the homepage JSON. Routes are dispatched by `path` checks inside `fetch`; helpers are module-level functions.
- **Database**: D1 (`pc-faster-store-preview-db` for Preview). Schema lives in `worker/migrations/`.
- **Frontend**: `frontend/src/App.tsx` hydrates the storefront from `/api/v1/categories`, `/api/v1/products` (paged) and `/api/v1/storefront`. Admin is `frontend/src/admin/*`. Cart is client-side (`localStorage`); the server validates and recalculates everything at checkout.
- **Laravel (`backend/`, `backend-source/`)**: legacy skeletons, **not deployed**. The Worker is a superset of their routes and tables.

## 3. File map

| Path | Responsibility |
|---|---|
| `worker/src/index.js` | API Worker: all routes, auth, RBAC, order logic (`placeCustomerOrder`), idempotency (`createCustomerOrderIdempotent`), receipts, admin routes |
| `worker/src/storefront-gateway.js` | Active storefront gateway |
| `worker/src/storefront.js` | Archived GitHub-raw variant, not referenced by active config |
| `worker/wrangler.api.toml` | API Worker config (Preview env only; top level has no bindings) |
| `worker/wrangler.storefront.toml` | Storefront config (ASSETS + API service binding; Preview env only) |
| `worker/scripts/check-config.mjs` | Blocks Preview deploys with placeholders or Production names |
| `worker/migrations/0001..0004*.sql` | Schema in order (see §5) |
| `worker/seed/preview-demo-content.sql` | Preview-only demo rows. Never run on Production |
| `worker/tests/` | Tests (see §7). `helpers/d1-sqlite.mjs` is a test-only D1 adapter over `node:sqlite` |
| `frontend/src/lib/api/client.ts` | All API calls and response types (the contract) |
| `frontend/src/App.tsx` | Storefront bootstrap and timeouts |
| `frontend/src/pages/CartPage.tsx` | Checkout (sends `Idempotency-Key`, uploads receipt) |
| `frontend/src/admin/*` | Admin panel |
| `docs/` | Architecture, API contract, database, deployment, testing, storage, security |
| `.github/workflows/ci.yml` | CI: Worker tests, typecheck, build, browser checks (mocked and deployed) |

## 4. API contract (summary; full list in `docs/API_CONTRACT.md`)

- Public: `GET /api/v1/categories`, `GET /api/v1/products` (paged, max 60, `is_demo=0` only), `GET /api/v1/products/{slug}`, `GET /api/v1/storefront`, `GET /api/v1/payment-options`, `GET /api/v1/shipping-methods`, `GET /healthz`.
- Auth: `GET /sanctum/csrf-cookie` (sets `XSRF-TOKEN`), `POST /auth/login|logout`, `GET /auth/me` (admin); `POST /customer/register|login|logout`, `GET /customer/me` (customer).
- Writes need **both** the session cookie and an `X-XSRF-TOKEN` header equal to the `XSRF-TOKEN` cookie. Otherwise `419`.
- Status codes: `401` unauthenticated, `403` missing permission, `409` business conflict (stock, status, duplicate), `419` CSRF, `422` validation, `429` rate limit.
- `POST /customer/orders`: body `{items:[{product_slug,quantity,variant_id?,warranty_code?}], address_id, shipping_method, coupon_code?, note?, payment_method:"manual_receipt"}`. Optional header `Idempotency-Key` (8–128 chars, `[A-Za-z0-9_-]`): same key + same body returns the stored `201` with `Idempotent-Replayed: true`; same key + different body is `422`; a key whose order was rejected is released, so it can be retried.
- Receipts: `POST /customer/orders/{id}/receipt` (JSON base64, JPG/PNG/WebP ≤ 512 KiB, content sniffed), `GET /customer/orders/{id}/receipt/{rid}`. Admin: `GET /admin/orders/{id}/receipts/{rid}`, `GET .../file`, `PATCH .../receipts/{rid}` with `{status:"approved"|"rejected", note?}` (requires `payments.manage`; a receipt can be reviewed once; the review is a conditional write).
- Admin homepage: `GET|PUT /admin/homepage-sections` stores a JSON array in `store_settings` (raw JSON editor today; see §9).

## 5. Database

- Money: integer Toman. Never floats.
- Stock available = `inventories.quantity - reserved_quantity` (CHECK constraints enforce it). Orders reserve stock in one `DB.batch` transaction.
- Order and payment states are separate. A receipt is not a payment until approved.
- Migrations applied so far: `0001_initial` (base schema, RBAC seed, warehouse `MAIN`), `0002_commerce_extensions` (warranties, `request_idempotency`), `0003_demo_data_flag` (**not idempotent**, `ALTER TABLE`), `0004_payment_receipts` (additive; idempotent). Note: 0002 does not write to `schema_migrations`; this is known and documented.
- To add a migration: create `worker/migrations/0005_<name>.sql`, make it additive, add a test in `worker/tests/migrations.test.mjs`, and document it in `docs/DATABASE.md`.

## 6. Cloudflare configuration

- Config is in `worker/wrangler.api.toml` and `worker/wrangler.storefront.toml`. Only `[env.preview]` is defined.
- Bindings: API → `DB` (D1). Storefront → `ASSETS` (from `frontend/dist`), `API` (service binding).
- `database_id` is a placeholder until the owner supplies the Preview ID. `npm run deploy:*:preview` refuses to run while the placeholder remains.
- R2 is **not** bound. See `docs/STORAGE.md` for the approval-gated plan.
- Full steps: `docs/DEPLOYMENT.md`.

## 7. Local setup, tests and troubleshooting

```bash
# Worker tests (real SQLite via node:sqlite; Node 22.13+)
cd worker && npm ci && npm test

# Config dry-run (no network deploy; bundles the Workers)
npx wrangler deploy -c wrangler.api.toml --env preview --dry-run --outdir /tmp/api-dry

# Local API against a local D1 (persisted outside the repo)
npx wrangler d1 migrations apply pc-faster-store-preview-db --local --persist-to /tmp/pcf-d1 -c wrangler.api.toml --env preview
npx wrangler dev -c wrangler.api.toml --env preview --local --persist-to /tmp/pcf-d1 --port 8787
# NOTE: port 8787 is the app. Other ports printed by wrangler (for example the inspector) return 403.

# Frontend
cd frontend && npm ci && npm run typecheck && npm run build
```

Troubleshooting:
- `Forbidden` from a local port: you hit the inspector. Use the app port.
- `no such table: payment_receipts`: migrations 0004 not applied to that database.
- Receipt returns `409 "رسید هم‌زمان ..."`: another reviewer changed it first. Refresh.
- Checkout `409` with a stock message: the key is released; refresh the cart and retry.

## 8. Testing rules

- Node tests: `worker/tests/*.test.mjs`. CI runs them.
- Integration tests run the real Worker against real SQLite. Do not replace them with hand-written mocks of business logic.
- Mutation check: when adding protection, temporarily break it and confirm a test fails. Restore before committing.
- Playwright tests in CI that use `page.route` fixtures prove frontend rendering only. They are not end-to-end proof. Label results accordingly.
- A test that was not run is not a passing test. Report it as not run.

## 9. Status by area (as of this commit)

| Area | Status |
|---|---|
| Auth (admin/customer sessions, CSRF, PBKDF2, login throttling) | Working; covered by existing tests |
| Categories, products, variants, warranties, stock | Read API working; admin CRUD for products/categories working in API and UI |
| Brands | API exists; **no admin UI** |
| Product images | Paths only; **no upload** (see `docs/STORAGE.md`) |
| Cart | Client-side `localStorage`; server validates at checkout (intentional for now) |
| Wishlist, addresses, notifications, profile | API and UI working |
| Orders | Working; optional Idempotency-Key added in this branch |
| Receipts | Table created (0004); upload and review working; review is race-safe via conditional write; storage is D1 (base64) |
| Online payment | Not configured (`gateway` returns 503); honest, not faked |
| Shipping, coupons | Working in API; admin UI for shipping exists; coupon edit/delete missing |
| Banners, content pages | Create/list/archive; **no edit UI** |
| Homepage sections | Stored and rendered from API; **admin edits raw JSON only**. Structured editor is planned (Stage 6) |
| Reviews | Admin moderation working |
| Admin preferences, reports | Working |
| Audit logs | Written; **no viewer UI** |
| Cloudflare configs | Added (Preview only); deploy is manual; CI does not deploy |
| CI deploy | Not implemented |

## 10. Open decisions (owner)

1. Preview D1 `database_id` for `wrangler.api.toml` and `wrangler.storefront.toml`.
2. Approve an R2 bucket for receipts and product images (creates a billable resource).
3. Whether `frontend/dist` stays committed (CI commits it today).
4. Whether the cart should become server-side.
5. Whether Laravel backends can be archived after parity review.
