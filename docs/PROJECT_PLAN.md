# PC FASTER Cloudflare — nine-stage implementation plan

## Non-negotiable constraints
1. The original storefront UI is the design authority; visual redesign and source UI edits are out of scope.
2. Backend DTOs and endpoints must serve the existing frontend.
3. Production and Preview use distinct Workers and D1 databases.
4. No AI Agent resources, secrets, service bindings or quotas are reused.
5. Demo records are isolated to Preview and blocked from checkout.

## Progress

| # | Stage | Current result | Status |
|---|---|---|---|
| 1 | Preserve original source | 223 source files copied; original repository left untouched; frontend source tree in development matches the original snapshot | Complete |
| 2 | Audit UI and contracts | Existing React pages, data provider, API client and admin routes reviewed; preservation contract documented | Partial; full visual/E2E review remains |
| 3 | Database design | Separate EU Production/Preview D1 databases, 43 tables, migrations and Preview-only sample content | Complete for current schema |
| 4 | Worker API and security | Separate API Workers; cookie sessions, PBKDF2 password verification, CSRF, CORS allowlist, rate limits, permission gates and audit logging | Implemented; live E2E still pending |
| 5 | Storefront catalogue | Public categories/products endpoints and seeded Preview categories, brands and 43 demo products | Backend complete; untouched frontend still uses its original local catalogue |
| 6 | Customer account and checkout | Customer auth/profile/address/wishlist/notification/order API paths exist; unpaid order flow and demo-product purchase guard exist | Backend partial; original customer UI remains unconnected |
| 7 | Admin panel | Original admin UI files restored unchanged; API routes exist for catalog, preferences, reviews, banners/content and other management functions | Partial; first Super Admin not provisioned and live admin test pending |
| 8 | Hosting and CI | Production and Preview storefront gateway Workers deployed; each routes API paths through a Service Binding; Vite single-file build and CI verified | Partial; GitHub raw-content origin is temporary |
| 9 | Acceptance and release | Preview sample dataset and independent Production resources ready; deployment metadata and bindings verified | Partial; browser E2E, first admin, native static assets, verified Production data, payment/shipping and custom domain remain |

## Live environments

| Environment | Storefront | API | D1 |
|---|---|---|---|
| Preview | https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev | https://pc-faster-store-preview-api.mmqb2002-04f.workers.dev | `pc-faster-store-preview-db` |
| Production | https://pc-faster-storefront.mmqb2002-04f.workers.dev | https://pc-faster-store-api.mmqb2002-04f.workers.dev | `pc-faster-store-db` |

Both storefront gateways route `/api/*` and `/sanctum/*` through an API Service Binding. `/healthz` probes the matching API's public categories endpoint.

## Verified Preview data

- 16 categories.
- 23 brands.
- 43 products, all `is_demo=1`.
- 10 approved sample reviews.
- 3 sample banners.
- 4 published sample content pages.
- 5 inactive demo reviewer accounts.
- 0 orders.

Production has no seeded demo products, users or orders.

## Verification notes

- The frontend CI production build completed successfully in run `52273947797`.
- The TypeScript check is configured as non-blocking so the untouched original frontend can still build. The original source reports four known TypeScript errors; this is not a clean typecheck.
- Frontend source files under `frontend/src/**` were compared against `main` and showed no source diff. The only frontend-path addition is the generated `frontend/dist/index.html`.
- Cloudflare metadata confirms both storefront Worker deployments, matching Service Bindings and matching D1 bindings on the API Workers.
- Browser-based site rendering and live E2E requests could not be independently exercised from this execution environment; the supplied URLs should be opened in a normal browser for that final verification.

## Release blockers

- Storefront delivery currently uses a cached public GitHub raw-content origin; migrate it to native Workers Static Assets through a repeatable upload pipeline.
- R2 is not enabled for this account and Pages Git integration failed. No paid subscription was added.
- No initial Super Administrator exists yet; use the private one-time bootstrap flow rather than a committed default password.
- Preview's data is labelled demo and cannot be considered verified commercial inventory.
- Production catalogue/stock, shipping rates, payment provider configuration and legal/store settings are not complete.
- Customer account pages remain the original unconnected experience by design.
- No custom domain has been attached yet.

## Production acceptance gate

Do not declare production-ready until static assets are deployed natively, a first admin is securely provisioned, verified catalogue/stock is loaded, payment/shipping are configured, and browser visual regression plus auth/RBAC/order-flow tests pass.
