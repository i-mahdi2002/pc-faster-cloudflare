# PC FASTER — Preview deployment and environment status

Audit date: 2026-12-29. All new code work remains isolated to `cloudflare-development` and Preview. Production has not been modified.

## Environment boundary

| Environment | Storefront Worker | API Worker | Database |
|---|---|---|---|
| Preview | `pc-faster-storefront-preview` | `pc-faster-store-preview-api` | `pc-faster-store-preview-db` |
| Production | `pc-faster-storefront` | `pc-faster-store-api` | `pc-faster-store-db` |

Preview and Production use independent Workers, service bindings and D1 databases.

## Preview URLs

- Storefront: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/
- Admin: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/admin
- First Owner setup: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/admin/setup
- Health: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/healthz
- Categories: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/api/v1/categories
- Products: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/api/v1/products
- Storefront data: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/api/v1/storefront

## Currently active Cloudflare versions

### Storefront Preview Worker

- Active version: v32
- Version ID: `e573651e-670d-46cb-9606-cd5b7e7c1c73`
- Deployment ID: `deea6b8d-0578-4913-bc68-275299472824`
- Traffic: 100%
- Active deployment annotation references commit `898758756379dd04a6639b2598e3d59cc7117e4d`.
- Assets binding: `ASSETS`.
- API service binding: `API` → `pc-faster-store-preview-api`.

### API Preview Worker

- Active version ID: `5af297eb-c08f-47e2-a9d3-79409e4e7bd2`
- Deployment ID: `fc762493-6c26-47f8-a147-e1f154cf45d1`
- Traffic: 100%
- D1 binding points to the Preview database.

The active storefront version is older than the current development branch changes. Do not describe the new fixes as deployed.

## CI and release pipeline

GitHub Actions currently:
- Runs Worker tests, Preview HTTP smoke tests, TypeScript typecheck and Vite production build.
- Generates the exact Workers Static Assets manifest from `frontend/dist`.
- Commits the build output to the development branch.
- Tests the new build locally in Chromium (newly added gate) and separately tests the already deployed Preview URL.
- Uploads build and screenshot artifacts.

**The workflow does not upload/activate a new Cloudflare Worker version or Static Assets bundle.** Build success and Preview deployment are not the same. A future deployment step must upload the generated assets, create a Worker version retaining all current bindings/settings, activate it only on Preview and then verify the active deployment. Do not add a Production deploy step to this workflow.

## First Owner provisioning

The first Owner setup is protected by Cloudflare Access:
- Access organization domain: `wild-feather-fb5a.cloudflareaccess.com`.
- Only the configured Owner identity is allowed.
- Owner completes OTP through `/admin/setup`, chooses a password of at least 16 characters, and submits the form.
- API verifies the signed Access JWT (signature/JWKS, issuer, audience, expiry and exact email) before atomic first-owner creation.

Owner creation has not been confirmed. Do not assume a usable Super Admin exists until the form succeeds. Never place passwords, JWTs or bootstrap credentials in Git, documentation or chat.

## Preview data readiness

Read-only D1 checks on 2026-12-29 found:
- 43 products, all demo; zero verified public products.
- 16 active categories and 23 active brands.
- 43 image records, but no specs/attributes, variants or warranties.
- No store profile or bank-transfer configuration.
- Three banners, all inactive; four CMS pages, none published.
- Zero navigation rows.
- One active coordination-only shipping method with zero displayed price.
- Zero orders.

The public shop being empty is expected from this data state. Do not activate demo products to make it look populated. Checkout must stay blocked until verified product, bank and shipping details are configured.

## Changes and deployments during this audit

Source fixes have been committed to `cloudflare-development`, including explicit product demo state, price mapping, product specifications/variant stock hydration, product pagination, managed homepage fallback removal, dynamic Header settings/banner mapping and documentation corrections. The source branch is newer than active Preview v32. No Cloudflare deployment was performed during this audit.

## Release rules

- Only deploy to Preview after source tests pass.
- Preserve the existing `ASSETS`, API service binding and SPA configuration.
- Never point Preview at Production D1.
- Production changes require a separate explicit request and acceptance gate.

## Reproducible Cloudflare configuration (added in the reconstruction branch)

Source of truth for the Workers is now in the repository:

- `worker/wrangler.api.toml`: API Worker. Bindings: `DB` (D1 `pc-faster-store-preview-db`). The top level has **no bindings** on purpose.
- `worker/wrangler.storefront.toml`: storefront gateway. Bindings: `ASSETS` (from `frontend/dist`, SPA fallback) and `API` (service binding to `pc-faster-store-preview-api`).
- `worker/scripts/check-config.mjs`: refuses a Preview deploy while `REPLACE_WITH_*` placeholders remain, and refuses top-level bindings or non-Preview names.

### Deploying Preview (manual; CI does not deploy yet)

```bash
cd worker
npm ci
# 1. Put the real Preview D1 UUID into wrangler.api.toml (database_id). Do NOT commit secrets.
# 2. Apply migrations to PREVIEW only, in order (0001..0004). Check first with a dry run:
npx wrangler d1 migrations list pc-faster-store-preview-db -c wrangler.api.toml --env preview --remote
npx wrangler d1 migrations apply pc-faster-store-preview-db -c wrangler.api.toml --env preview --remote
# 3. Deploy the API, then build the SPA and deploy the storefront:
npm run deploy:api:preview
cd ../frontend && VITE_API_BASE_URL=/api/v1 npm run build && cd ../worker
npm run deploy:storefront:preview
```

Verify the Preview URL afterwards: `/healthz`, `/api/v1/storefront`, and that the Cloudflare version annotation matches the branch commit. Never run these commands with a Production name or Production database ID.

### Not covered yet
- Production configuration is intentionally absent. It needs its own reviewed file, its own D1 and explicit owner approval.
- R2 bindings: see `docs/STORAGE.md`.
- Secrets: none are required. Any future secret is set with `wrangler secret put` and never stored in Git.
