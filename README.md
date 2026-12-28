# PC Faster Cloudflare

Independent Cloudflare edition of the original PC FASTER storefront and commerce API.

## Non-negotiable product rules

- The original React frontend is the source of truth for design and interactions.
- Do not redesign, restyle, or edit the original React pages/components/styles for this migration.
- Backend contracts must adapt to the existing storefront and admin UI.
- Production and Preview use distinct Workers and D1 databases.
- No Worker, D1, R2 bucket, KV namespace, Queue, secret, token, or service binding is reused from PC Faster AI Agent.
- Demo records remain isolated to Preview and must never be sold as verified stock.

## Repositories and branches

- Original source: `i-mahdi2002/pc-faster` (left unchanged).
- Cloudflare edition: `i-mahdi2002/pc-faster-cloudflare`.
- `main`: exact initial source snapshot (223 files).
- `cloudflare-development`: Cloudflare Workers, D1, CI, preview data and deployment documentation.

## Cloudflare resources

| Purpose | Worker / database |
|---|---|
| Production storefront gateway | `pc-faster-storefront` |
| Preview storefront gateway | `pc-faster-storefront-preview` |
| Production API | `pc-faster-store-api` |
| Preview API | `pc-faster-store-preview-api` |
| Production D1 | `pc-faster-store-db` |
| Preview D1 | `pc-faster-store-preview-db` |

Both D1 databases use EU jurisdiction and currently contain 43 tables. The API Workers are bound only to their corresponding database. The storefront gateways use a Service Binding to the matching API Worker.

## Live links

### Preview — contains demo data
- Storefront: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev
- Health check: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/healthz
- Categories API: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/api/v1/categories
- Products API: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/api/v1/products

### Production — database currently empty
- Storefront: https://pc-faster-storefront.mmqb2002-04f.workers.dev
- Health check: https://pc-faster-storefront.mmqb2002-04f.workers.dev/healthz
- Production API: https://pc-faster-store-api.mmqb2002-04f.workers.dev

## Preview seed

The Preview database contains:
- 16 categories and 23 brands.
- 43 catalogue products, all explicitly flagged `is_demo=1`.
- 10 approved reviews with sample copy and five inactive demo reviewer accounts.
- 3 clearly labelled sample banners.
- 4 published sample content pages.
- 0 orders.

The Production database has not been seeded with demo records. The Preview-only SQL source is `worker/seed/preview-demo-content.sql`; never apply it to Production.

## Frontend preservation and current integration boundary

All source files under `frontend/src/**` match the original `main` snapshot; the only additional file under `frontend/preview`-related output is the generated `frontend/dist/index.html`. The React code, page components, CSS, local assets and interactions were not changed.

The Vite build uses a same-origin API base (`/api/v1`). The live gateways route `/api/*` and `/sanctum/*` to the corresponding API Worker. The current unmodified frontend still reads its original local editorial/catalogue data; automatic hydration from D1 has deliberately not been introduced because that would require editing the frontend data layer. The API and database are live independently at the listed same-origin paths.

## Gateway delivery note

Both storefront gateways currently fetch the successful single-file Vite artifact from the public GitHub branch and cache it at Cloudflare edge. This provides one Worker URL for frontend and API, but it is a temporary delivery bridge, not the final Workers Static Assets upload. The Cloudflare account returned an R2-not-enabled response and Pages Git integration could not be connected. No paid Cloudflare subscription was enabled.

## CI and verified status

GitHub Actions run locked dependency installation and a Vite production build. Latest relevant CI run `52273947797` completed successfully, including the production build and Preview artifact commit. TypeScript validation is currently diagnostic/non-blocking because the untouched original source has four known type errors in `AdminPage.tsx`, `SectionsA.tsx`, `FilterableProductGrid.tsx` and `store.tsx`; these files were not edited to hide those errors.

The Worker gateways were uploaded as Cloudflare Worker deployments and their Service Bindings, D1 Worker bindings, workers.dev settings and deployment percentages were verified through Cloudflare account APIs. Direct browser-level E2E and visual-regression verification remains outstanding.

## Remaining production prerequisites

- Move the temporary GitHub raw-content origin to native Workers Static Assets using a repeatable upload pipeline.
- Create the first Super Administrator through the private one-time bootstrap flow; no default admin or password is stored in source.
- Complete customer account UI/data integration without altering the approved design, if the user later authorizes non-visual data-layer changes.
- Load verified Production products, price, variants, stock, categories, brands and licensed media.
- Configure real shipping rules and a payment gateway before accepting paid orders.
- Run live browser visual, API, authentication, RBAC and order-flow tests.
- Attach the user's custom domain when it is provided.
