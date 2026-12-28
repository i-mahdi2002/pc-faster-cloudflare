# Cloudflare deployment

## Resources

| Environment | Storefront gateway | API Worker | Database |
|---|---|---|---|
| Preview | `pc-faster-storefront-preview` | `pc-faster-store-preview-api` | `pc-faster-store-preview-db` |
| Production | `pc-faster-storefront` | `pc-faster-store-api` | `pc-faster-store-db` |

Both D1 databases are EU jurisdiction and currently have 43 tables. API Workers bind only to their own environment's D1 database. Each storefront gateway has a Service Binding named `API` to its matching API Worker.

## URLs

### Preview (seeded demo data)
- Storefront: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev
- Health: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/healthz
- Categories: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/api/v1/categories
- Products: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/api/v1/products

### Production (D1 currently empty)
- Storefront: https://pc-faster-storefront.mmqb2002-04f.workers.dev
- Health: https://pc-faster-storefront.mmqb2002-04f.workers.dev/healthz
- API: https://pc-faster-store-api.mmqb2002-04f.workers.dev

## Preview database

The Preview D1 database contains 16 categories, 23 brands, 43 demo products, 10 approved sample reviews, 3 sample banners, 4 published sample content pages and 5 inactive demo reviewer accounts. It contains zero orders. All 43 products have `is_demo=1`. Seed source: `worker/seed/preview-demo-content.sql`.

The seed must never be applied to Production. Production has not been seeded with demo records.

## Frontend build

GitHub Actions install locked dependencies, run the TypeScript diagnostic and build `frontend/`. The TypeScript diagnostic is non-blocking due to four known errors in untouched original source files. The Vite production build completed successfully in run `52273947797`. The workflow commits the single-file build artifact to `frontend/dist/index.html`; the original `frontend/src/**` source tree remains identical to `main`.

## Gateway behavior

The frontend is served from the successful CI-built single-file HTML artifact using a public raw GitHub URL and Cloudflare edge caching. `/api/*` and `/sanctum/*` are forwarded through the Worker Service Binding to the appropriate API Worker. The `/healthz` route probes the API via `/api/v1/categories`.

This is a live one-origin Worker deployment, but the GitHub raw-content origin is a temporary bridge. Native Workers Static Assets deployment remains the preferred final state.

## Limitations and remaining release work

- Cloudflare R2 is not enabled for this account; enabling it from the dashboard is a prerequisite for R2 buckets. No paid subscription was added.
- Pages project creation failed due to the account's Pages Git integration response; the storefront is currently deployed as a Worker instead.
- No custom domain is connected. The future custom domain can be attached to the gateway Worker.
- The frontend source is intentionally unmodified and continues to use its original local data provider; the same-origin API is available, but automatic D1 hydration is not wired into the existing UI.
- No first Super Administrator has been provisioned.
- Production D1 is empty of verified catalogue/customer/order data.
- Payment provider secrets and shipping-rate configuration are not set. No paid checkout is active.
- Browser-level visual regression and live end-to-end testing remain outstanding because direct external browser requests could not be made from this execution environment.

## Production release sequence

1. Replace the temporary GitHub source fetch with native Workers Static Assets deployment.
2. Securely provision the first Super Administrator through the one-time bootstrap flow.
3. Load verified Production categories, products, prices, variants, stock and licensed media.
4. Configure real shipping rules and payment provider secrets.
5. Run visual regression, authentication, RBAC, cart and checkout security tests in a normal browser.
6. Attach the custom domain after the user provides it.
