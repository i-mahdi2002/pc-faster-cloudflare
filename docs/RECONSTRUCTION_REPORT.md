# PC FASTER Cloudflare — Reverse-Engineering and Reconstruction Report

Status: **Stage 1 (reverse engineering) and Stage 2 (report) — discovery only. No runtime code, schema, or deployment changes were made.**
Branch: `arena/77dc14a7-pc-faster-cloudflare` (base `0240dd6`, identical to `arena/backup-full-project-2026-12-29` on the remote at time of review).
Production: untouched. No deployment performed.

## 1. Repository inventory

| Path | Contents | Role |
|---|---|---|
| `frontend/` | React 19 + TS + Vite 7 + Tailwind 4 storefront and `/admin` SPA | **Frozen design contract**. Do not rewrite. |
| `worker/src/index.js` | ~1,500-line single-file API Worker (D1) | Authoritative API. Auth, RBAC, catalog, orders, payments, admin, CSRF. |
| `worker/src/storefront-gateway.js` | Active gateway: Static Assets + `env.API` service binding for `/api` and `/sanctum` | Active storefront entry. |
| `worker/src/storefront.js` | Older variant that fetched the frontend from GitHub raw | Archived; not referenced by active config. |
| `worker/migrations/0001–0003` | D1 schema, commerce extensions, demo flag | See §4. |
| `worker/seed/preview-demo-content.sql` | Preview-only sample reviews/banners/pages, disabled demo users | Preview DB only. |
| `worker/tests/*.test.mjs` | 25 `node --test` cases (admin CSRF, demo isolation) | Pass locally (25/25). |
| `worker/source-snapshot/` | Immutable pre-hardening export | Audit reference; keep. |
| `backend/`, `backend-source/` | Laravel 12 + Sanctum skeletons: auth, categories, products, preferences; 2026-12-14 core migration | **Legacy originals.** Fully superseded by `worker/` (superset of routes and tables). Not deployed. Keep until Stage 9 parity tests exist, then archive. |
| `docs/` | 15 Markdown files + `preview-assets-manifest.json` | Documentation; several are stale (see §8). |
| `.github/workflows/` | `ci.yml` (482 lines), `assemble-worker-source.yml`, `import-source-snapshot.yml` | CI builds and tests; **does not deploy Worker**. |

### Cloudflare configuration
- **No `wrangler.toml` / `wrangler.jsonc` exists anywhere in the repository.** Bindings (`DB`, `API`, `ASSETS`), route names, and environment separation are therefore not reproducible from source. This is a Stage 10 blocker.
- Hostnames referenced in code: `pc-faster-storefront-preview`, `pc-faster-store-preview-api`, `pc-faster-storefront` (production name, hard-coded in CORS/Origin checks), D1 `pc-faster-store-preview-db`.

## 2. Frontend ↔ API contract (derived from `frontend/src`)

Public (`lib/api` + `App.tsx` bootstrap):
- `GET /api/v1/categories`, `GET /api/v1/products?per_page=60&page=N` (paginated, loads all pages up to 100), `GET /api/v1/storefront` (settings incl. `store_profile`, `homepage_sections`, banners, pages, shipping methods).
- `GET /api/v1/products/{slug}`.

Customer (`customerApi`): register, login, me, logout, profile PUT, addresses CRUD + default, notifications list/read/read-all, wishlist GET/POST/DELETE, orders list/detail, `POST /customer/orders` (items, address_id, shipping_method, coupon_code, payment_method `manual_receipt|gateway`), `POST /customer/orders/{id}/receipt` (base64 upload).

Admin (`adminApi`, `AdminExtraSection`): login/me/logout, categories CRUD (+ DELETE), products list/create/update/archive, preferences global/personal, reports summary, orders list/detail/status PATCH, inventory list/PATCH, customers list/create/PATCH, reviews list/PATCH, coupons list/create, banners and content pages list/create/delete, `homepage-sections` GET/PUT (raw JSON editor), store-settings GET/PUT, shipping-methods CRUD, admins list/create/roles PUT, roles, `admin/orders/{id}/receipts/{rid}` (+ `/file`) GET and PATCH approve/reject, `POST /api/v1/admin/bootstrap`, `POST /account/password`.

Worker coverage: every path above has a handler. Frontend requests are satisfied; no missing endpoint was found in this pass.

### Frontend behaviours that the backend must keep
- Bootstrap hydrates catalog and storefront settings independently with 15 s per-request timeouts; a failing `/storefront` must not hide products.
- Homepage: `HomePage` shows a controlled empty-state when `homepage_sections` is empty (must not be mistaken for an API failure).
- Product mapping expects `category.slug`, `brand.name|brand_name`, `images[].is_primary`, `variants[].price_delta_toman|stock_quantity`, `warranties[].code|label|months|price_delta_toman`, `specs[]`, `contentMode`.
- Checkout uses `variant_id`, `warranty_code`, `shipping_method` code; totals are server-recalculated.

## 3. Feature inventory: original vs Cloudflare port

| Capability | Original (Laravel skeleton) | Cloudflare Worker now | Gap |
|---|---|---|---|
| Admin login / RBAC / permissions | Yes (basic) | Yes, DB-backed roles/permissions, session + CSRF | None observed |
| Categories / products CRUD | Yes | Yes | Product **images are path strings only**; no upload/storage (no R2 binding). |
| Brands | No | Routes exist (`/admin/brands`) | Admin UI missing. |
| Variants / warranties / attributes | No | Read path yes; admin write partly | Admin UI for variants/warranties/attributes absent. |
| Inventory | Table only | Adjust + low-stock + reservations | Admin UI is a flat table; no warehouse management UI. |
| Cart | Table only | **No cart API.** Cart is `localStorage` in frontend (`lib/store.tsx`). | Server cart tables exist (`carts`, `cart_items`) but unused. Acceptable per current UX; document. |
| Wishlist | No | Yes (customer) | — |
| Orders + reservations | No | Yes, atomic D1 batch | Admin status PATCH present; no refund/cancel-restock flow reviewed. |
| Manual receipt payment | No | Upload + admin approve/reject | **Broken: `payment_receipts` table is never created (see §4.1).** |
| Online gateway | No | `payment-options` returns `gateway.enabled=false` | Honest placeholder; not wired. |
| Shipping methods | No | CRUD + public list | Admin UI yes. |
| Coupons | No | Create/list; checkout validation | No update/delete UI. |
| Banners | No | Create/list/delete(archive) | Image path only; no upload. |
| Homepage sections | No | GET/PUT JSON blob in `store_settings` | **Only a raw JSON editor.** No section CRUD, ordering UI, drafts, preview, publish/unpublish, product/category pickers. The frontend's local `data/homepage-sections.ts` is dead reference data (not imported). |
| Content pages | No | Create/list/archive; public published list | Update/edit UI missing. |
| Reviews | No | List + approve/reject | Preview seed only. |
| Notifications | No | Customer list/read | Admin side none. |
| Customer addresses / profile | No | Yes | — |
| Admin preferences | Yes | Yes | — |
| Audit logs | Table | Written on sensitive actions | No admin viewer. |
| Account password change | No | Yes (admin & customer) | — |
| Owner bootstrap via Cloudflare Access | No | Yes (JWT verified, race-safe batch claim) | — |
| Reports summary | No | Yes | — |

## 4. Database findings

### 4.1 Critical: missing `payment_receipts` table
`payment_receipts` is read/written at `worker/src/index.js` lines ~682, 789, 796, 1227, 1244, 1252, but **no migration creates it** (`grep` over `worker/migrations` returns nothing). Effect: customer receipt upload and admin receipt review fail at runtime with a D1 "no such table" error. Preview D1 must have been created out-of-band or the path has never been exercised.
- Required fix: additive migration `0004_payment_receipts.sql` with `CREATE TABLE IF NOT EXISTS payment_receipts(...)` matching the columns used in code (`order_id, payment_id, user_id, file_name, content_type, file_size, receipt_base64, status, review_note, reviewed_by, reviewed_at, created_at`) and indexes on `(order_id)` and `(status)`.
- **Schema change — requires explicit user approval before applying** (rule: schema change → document and stop). Additive and reversible, but the table holds customer uploads; the store-side retention policy also needs a decision (base64 in D1 is size-limited; R2 is the usual alternative).

### 4.2 Other schema observations
- `request_idempotency` (0002) is created but **not used** by any handler. Order creation is therefore not retry-safe despite the migration's stated purpose. Either wire it in (idempotency-key header) or document it as unused.
- `carts`/`cart_items` exist but are unused (cart is client-side).
- `products.deleted_at` and `archived` status both exist; archive uses status.
- `inventories` unique key uses `variant_key` (`0` when no variant) — correct for SQLite NULL semantics, keep.
- Indexes are present for main list queries; no FTS for product search (LIKE scans). Acceptable at current scale; note for Stage 8.
- Money stored as integer Toman — correct.
- Foreign keys enabled; `ON DELETE` choices are mostly sane. `products.category_id ON DELETE RESTRICT` is intentional.
- Migration versioning uses `schema_migrations` rows inserted by SQL, but **no runner enforces order or checksums**; migrations are applied manually via wrangler. Document and add a checked runner in Stage 5.
- `0003` uses `ALTER TABLE ... ADD COLUMN` — not idempotent; re-running fails. Acceptable only with migration tracking.

## 5. Security findings

1. **Hard-coded hostnames in code** (`index.js` lines ~187, 301, 813): Production and Preview origins are literals. Acceptable for two fixed environments but must move to environment variables in Stage 3/10.
2. **CSP allows `'unsafe-inline'` for script and style** (`storefront-gateway.js`). Needed by the current Vite build's inline style/theme script; tighten with hashes/nonces in Stage 8 only after measurement.
3. **Session cookies and CSRF** are implemented correctly on reviewed paths (double-submit with hashed CSRF token in `user_sessions`, PBKDF2 210k iterations, login throttling via `login_attempts`).
4. **Password policy inconsistency**: admin creation requires ≥16 chars (frontend and worker), account password change requires ≥12. Document the intent; align in Stage 6.
5. **Receipt images stored as base64 in D1** — size and cost risk; see §4.1.
6. **Demo isolation** relies on exact Host/Origin matching. Works, but a misconfigured custom domain silently hides the catalog. Needs an explicit environment flag.
7. **`/api/v1/admin/bootstrap` is Access-protected only by JWT verification and Origin check.** Acceptable; needs a regression test (exists partially in `admin-csrf.test.mjs`).
8. No secrets were found in tracked source during this pass. Confirm with a secret-scan step in CI (not present today).

## 6. Performance findings
- Storefront bootstrap issues one `/categories`, N `/products` pages (60 each, up to 100 pages), and one `/storefront`. For larger catalogs this is a request fan-out; add server-side pagination for the full-catalog load or a single `/storefront/catalog` endpoint that the frontend already tolerates. Measure first.
- `/storefront` runs four unbounded-cache queries per request; add `Cache-Control` on the public response (short TTL, invalidated on admin write) — keep admin-independent.
- Static assets: `vite-plugin-singlefile` is listed in devDependencies but **unused** by `vite.config.ts` (uses manualChunks). Remove only after dependency review (rule 1). Three.js chunk is 556 kB raw; `HardwareScene` is hidden (`showcase-3d` `visible:false`) and should be lazy-loaded.
- Build verified locally: typecheck passes; `vite build` succeeds with a >500 kB chunk warning.

## 7. CI/CD findings
- `ci.yml` runs: Worker tests, Preview HTTP smoke, typecheck, build, and a Playwright test against **a mocked API** (`page.route` fixtures). Mocked tests are acceptable only as frontend unit checks; they must not be reported as end-to-end proof (rule 13). Label them and add a real-Preview E2E job.
- `assemble-worker-source.yml` and `import-source-snapshot.yml` assemble Worker source from a snapshot; this is a workaround for the missing deploy config.
- CI **commits built `frontend/dist` into Git** (tracked files change on each build). This pollutes history and was the reason for my accidental diff; decide in Stage 10 whether `dist` is an artifact (move to Actions artifact) or a deployed asset. Do not change without confirmation.
- No Worker deploy, no D1 migration step, no environment separation in CI.

## 8. Documentation drift
- `docs/ARCHITECTURE.md` and `docs/API_CONTRACT.md` are current with the Worker design.
- `docs/DATABASE.md`, `docs/DATABASE_DESIGN.md` describe older Laravel-era schema; reconcile in Stage 5.
- `docs/DEPLOYMENT.md` describes a process that CI does not perform; reconcile in Stage 10.
- `frontend/docs/*` and `frontend/PROJECT_STATE.md` predate the current Worker; reconcile in Stage 7.
- Missing files requested by the plan: `ENVIRONMENT.md`, `DEVELOPMENT.md`, `FRONTEND_GUIDE.md`, `CHANGELOG.md`, `AI_DEVELOPMENT_GUIDE.md`, `SECURITY.md` (exists, needs update).

## 9. Ordered remediation plan (proposed)

| Order | Stage | Change | Risk | Needs approval? |
|---|---|---|---|---|
| 1 | 5 | Additive migration `0004_payment_receipts` (+ migration runner doc) | Low–medium: schema change | **Yes** |
| 2 | 3 | Add `worker/wrangler.toml` documenting Preview bindings (`DB`, `API`, `ASSETS`) with **no** Production bindings | Medium: deploy config | **Yes** |
| 3 | 4 | Wire `request_idempotency` into `POST /customer/orders` (additive header; no contract break) | Low | Recommended |
| 4 | 6 | Homepage section editor (add/edit/reorder/toggle/publish/draft/preview), backed by existing `homepage_sections` JSON with schema validation | Medium: admin UI extension, frontend preserved | No, but document |
| 5 | 6 | Admin screens for brands, variants, warranties, content-page edit, coupon delete | Low | No |
| 6 | 8 | Public `/storefront` caching, measured before/after | Low | No |
| 7 | 9 | Real-API E2E purchase test on Preview (signup→cart→order→receipt→approve) | Low | No |
| 8 | 10 | CI deploy workflow for Preview only; Production job gated and disabled | High | **Yes** |

## 10. Items I will NOT do without confirmation
- Delete `backend/`, `backend-source/`, `worker/source-snapshot/`, or the older `storefront.js`.
- Remove `vite-plugin-singlefile`, `request_idempotency`, `carts`/`cart_items`.
- Stop tracking `frontend/dist` in Git.
- Apply any migration to a live D1 database.

## 11. Verification performed in this stage
- `node --test worker/tests/*.test.mjs` → 25 pass / 0 fail.
- `frontend: npm ci` → success; `npm run typecheck` → exit 0; `npm run build` → success.
- Side effect: the build overwrote tracked `frontend/dist`; restored with `git checkout` + `git clean` on that path. Working tree verified clean (`git status` empty).

## 12. Open questions for the owner
1. Approve migration `0004_payment_receipts` (additive) to fix receipt upload/review?
2. Receipt storage: keep base64 in D1 (size-limited) or add R2? Expected maximum file size?
3. Approve adding a `wrangler.toml` with Preview-only bindings?
4. Should `frontend/dist` remain committed to Git?
5. Is the server-side cart intended (currently localStorage)? Current UX works; this is a product decision.
