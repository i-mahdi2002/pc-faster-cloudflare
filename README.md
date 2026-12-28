# PC Faster Cloudflare

Independent Cloudflare edition of the original PC FASTER storefront.

## Product rules
- The original React frontend is the source of truth for design and interactions. Preserve page composition, RTL order, brand palette, typography, spacing, animations, local assets, routes and existing component behavior.
- Backend contracts must adapt to the existing storefront and admin UI; do not redesign the storefront to simplify the API.
- Only small and necessary security, performance, accessibility, correctness and integration fixes are allowed.
- Never share a Worker, D1, R2 bucket, KV namespace, Queue, secret, token, or service binding with PC Faster AI Agent.

## Repositories and branches
- Original source: `i-mahdi2002/pc-faster` (read-only for this migration).
- Cloudflare edition: `i-mahdi2002/pc-faster-cloudflare`.
- `main`: exact initial source snapshot (223 files).
- `cloudflare-development`: Cloudflare API, frontend integration, migrations and current documentation.

## Cloudflare resources
| Purpose | Resource |
|---|---|
| Production API | `pc-faster-store-api` |
| Preview API | `pc-faster-store-preview-api` |
| Preview storefront | `pc-faster-storefront-preview` |
| Production D1 | `pc-faster-store-db` |
| Preview D1 | `pc-faster-store-preview-db` |

Both D1 databases use the EU jurisdiction and contain 42 tables. Preview has clearly flagged demo catalogue records; Production has no seeded customers, orders, stock or products.

## Preview
- Storefront: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev
- Preview API: https://pc-faster-store-preview-api.mmqb2002-04f.workers.dev
- Production API: https://pc-faster-store-api.mmqb2002-04f.workers.dev

The storefront Preview Worker currently serves the single-file Vite build from the public GitHub branch. This is a temporary delivery method, not the final Workers Static Assets or Pages setup.

## Documentation
- `docs/PROJECT_PLAN.md` — progress, stages and acceptance gates.
- `docs/ARCHITECTURE.md` — services and isolation boundaries.
- `docs/FRONTEND_PRESERVATION.md` — design preservation contract.
- `docs/DATABASE.md` — D1 schema and migrations.
- `docs/API_CONTRACT.md` — public, customer and admin API routes.
- `docs/ADMIN_PANEL.md` — roles, permissions and modules.
- `docs/SECURITY.md` — sessions, CSRF, CORS and checkout safety.
- `docs/DEPLOYMENT.md` — Cloudflare resources and release limits.
- `docs/TESTING.md` — CI checks and manual acceptance tests.

## Verified CI
GitHub Actions run `52252645684` passed the frontend TypeScript check and Vite production build. Run `52252645870` successfully assembled the deployed Worker source into `worker/src/index.js`.

## Remaining release prerequisites
- Enable R2 in the Cloudflare dashboard before creating upload buckets.
- Repair/install the Cloudflare Pages Git integration or move the storefront to Workers Static Assets.
- Configure a payment gateway and shipping rules before accepting paid orders.
- Provision the first Super Administrator through the one-time secure bootstrap flow.
- Load verified Production catalogue, stock, price, media and legal/store settings.
- Run browser-based visual and end-to-end testing against the live Preview URL.
