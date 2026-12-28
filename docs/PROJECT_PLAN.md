# PC FASTER Cloudflare — nine-stage implementation plan

## Non-negotiable constraints
1. The original storefront UI is the design authority; visual redesign is out of scope.
2. Backend DTOs and endpoints must serve the actual frontend components and their states.
3. The customer account, checkout and administrator panel are in scope.
4. Production and Preview use distinct Workers and D1 databases.
5. No resource, binding, secret, quota namespace or deployment from AI Agent is reused.
6. All demo records are excluded from Production and blocked from checkout.

## Progress

| # | Stage | Current result | Status |
|---|---|---|---|
| 1 | Preserve original source | 223 files copied to the Cloudflare repository and SHA-compared with the original tree; original repo unchanged | Complete |
| 2 | Audit UI and contracts | Design, API, account, admin and data-provider documentation reviewed; implementation follows the design preservation rules | In progress |
| 3 | Database design | Two EU D1 databases, 42 tables, indexes, base RBAC seeds and Preview-only demo catalogue | Complete for current schema |
| 4 | Worker API and security | Separate Production/Preview Workers; sessions, password hashing, CSRF, CORS, rate limits, permission checks and audit logging | Implemented; live E2E validation pending |
| 5 | Storefront catalogue | Public categories, products, brands, filters and details; frontend API hydration keeps existing editorial fields | In progress |
| 6 | Customer account and checkout | Customer auth, profile, addresses, notifications, wishlist and order endpoints; frontend account and checkout connected | Implemented; payment/shipping configuration pending |
| 7 | Admin panel | Product/category/preferences UI retained; additional server-backed admin modules and role screens connected | In progress; first admin account not provisioned |
| 8 | Hosting and CI | TypeScript/build CI passes; Preview Worker serves the single-file frontend; Pages Git integration failed and R2 is unavailable | Partial |
| 9 | Acceptance and release | Security guardrails, isolated environments and API source control in place; browser visual checks, real payment and Production catalog remain | Pending |

## Verified facts
- Source snapshot: 223 of 223 original files present, no differing blob SHA reported.
- Production D1: `pc-faster-store-db`; Preview D1: `pc-faster-store-preview-db`.
- Both databases have 42 tables.
- Preview catalogue: 16 categories, 23 brands and 43 demo products; zero customers and orders.
- Production: zero seeded products, customers and orders.
- Production API Worker, Preview API Worker and Preview storefront Worker exist as separate scripts.
- CI run `52252645684` passed; Worker source assembly run `52252645870` passed.

## Release blockers
- R2 is not enabled for this account; no bucket has been created and no paid subscription was added.
- Pages project creation failed due to the Cloudflare Pages Git integration response. The Preview Worker proxy is temporary.
- No payment provider or shipping rules are configured; checkout can only create an explicitly unpaid pending order, and demo records cannot be purchased.
- No initial Super Administrator exists yet. Do not put a default password in source control or assume an account email.
- Production catalogue and stock are empty; imported demo content is not considered verified commerce data.
- Browser-based visual regression and live end-to-end tests still need to be run.

## Acceptance gate
Do not declare production-ready until the initial admin, verified catalog/stock, object storage, payment/shipping configuration, browser visual tests and live API tests are complete.
