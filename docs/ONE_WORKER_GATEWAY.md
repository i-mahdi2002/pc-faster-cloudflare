# One-origin Cloudflare Preview

## Current layout

- `pc-faster-storefront-preview` is the public gateway Worker.
- `/api/*` and `/sanctum/*` are forwarded through the Worker service binding `API`.
- `API` points to `pc-faster-store-preview-api`.
- The API Worker binds only to `pc-faster-store-preview-db`.
- Static files are served through the gateway Worker's `ASSETS` binding.
- The gateway applies the SPA fallback for client-side routes and adds security headers.

## Frontend/API contract

- React/Vite frontend requests the same-origin `/api/v1` base path.
- The app bootstraps categories, verified products, store profile, homepage sections, banners, CMS pages and shipping methods from the Preview API.
- Demo products (`is_demo=1`) are excluded from public catalogue responses.
- Signed-in wishlist changes are synchronized with the customer's D1 wishlist.
- Product variants and active warranties are mapped from API responses; the selected warranty code is included in order creation.
- Cart state remains client-side until checkout; order creation revalidates products, stock, variants, price and address on the API.

## API Worker notes

- The navigation query reads `navigation_items.sort_order` and aliases it to `position` for the public response.
- Product list/detail responses include `warranties_json` for active product warranties.
- Admin writes require session authorization, role permission and CSRF validation.
- Customer addresses, wishlist, orders and payment receipts are user-scoped.
- Receipt images are stored in D1, not R2.

## Preview assets and deployment

- The latest frontend build is committed under `frontend/dist/`.
- `docs/preview-assets-manifest.json` lists the current build assets and their Cloudflare hashes.
- The active storefront Worker has not yet been redeployed with this latest manifest; its current static asset bundle is older than the latest CI build.
- To publish a new bundle, create a Worker assets upload session from the manifest, upload only the returned buckets, then create and deploy a new version of `pc-faster-storefront-preview` with the completion JWT, `ASSETS` binding and existing `API` service binding.
- Do not mark the new frontend build as live until the gateway version and live asset responses are verified.

## Health checks and CI

- `/healthz` checks the API service binding by requesting the public category endpoint.
- `/api/v1/categories` returns the public category tree.
- `/api/v1/products` returns only active, non-demo products.
- `/api/v1/storefront` returns public settings, banners, pages, navigation and shipping methods.
- GitHub Actions runs CSRF regression tests, Preview HTTP smoke tests, TypeScript typecheck and a production-mode frontend build.
- CI builds are serialized so parallel runs cannot race while committing `frontend/dist`.

## Remaining gates

- First Owner setup must be completed through the one-time private bootstrap flow.
- Two admin and two customer Preview accounts must be created after Owner sign-in.
- Real bank-transfer details and shipping prices are required before checkout can accept real orders.
- No verified public products exist yet; import real catalogue data before enabling sales.
- Full browser visual regression and authenticated end-to-end checkout testing remain outstanding.
- Production and its D1 database remain untouched.
