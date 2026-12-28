# PC FASTER Cloudflare Architecture

## Current Preview request flow

Browser → `pc-faster-storefront-preview` Worker.

- Static frontend files are served through the Worker's Workers Static Assets binding.
- `/api/*` and `/sanctum/*` are forwarded through the API service binding to `pc-faster-store-preview-api`.
- The API Worker reads/writes only the Preview D1 database `pc-faster-store-preview-db`.
- `/sanctum/csrf-cookie` is retained as a compatibility route for the frontend client. The application session and permission checks are implemented by the Worker; this is not a Laravel runtime.

## Current resources

- Frontend source: `i-mahdi2002/pc-faster-cloudflare`, branch `cloudflare-development`.
- Original design/source reference: `i-mahdi2002/pc-faster`, branch `main`.
- Storefront Worker: `pc-faster-storefront-preview`.
- API Worker: `pc-faster-store-preview-api`.
- Preview D1: `pc-faster-store-preview-db`.

Production resources are separate. Do not bind Preview to Production D1 or publish Preview test content to Production.

## Data flow

- `/api/v1/categories` returns active category records.
- `/api/v1/products` returns active, non-demo products with pagination, images, attributes/specifications, variants, warranty records and stock aggregates.
- `/api/v1/storefront` returns public store settings, active banners, published pages, active navigation records and shipping methods.
- Admin endpoints are protected by Worker sessions, CSRF validation and permission checks.
- Order totals and stock reservations are recalculated by the API Worker; browser totals are explanatory only.

## Deployment and verification boundary

GitHub Actions currently runs tests, typecheck, Vite build, creates the exact asset manifest, commits the built `frontend/dist` files and tests the currently deployed Preview URL. It does **not** publish a new Worker version or upload/activate the newly generated Static Assets bundle.

Consequently, a passing GitHub Actions run can validate the source build and the previously deployed Preview, but it does not mean the tested source is live. Before reporting a deployed fix, compare the active Worker version annotation/source commit against the branch commit and verify the site after deployment.

As of the migration audit, Preview Worker v32 was active with source annotation commit `898758756379dd04a6639b2598e3d59cc7117e4d`. The current development changes are newer and have not yet been deployed. Do not represent the live Preview as containing those changes until a new version is activated.

## Data safety

- Demo products remain hidden from the public catalog and checkout.
- Do not convert a demo product into a verified product without confirming its name, SKU, price, technical specifications, images, stock and sales authorization.
- Do not invent store contact details, banking information, shipping prices, customer reviews or project-gallery entries.
- The checkout remains blocked until valid store/payment/shipping settings and verified products are configured.
- Never deploy to Production as part of Preview debugging.
