# PC FASTER Cloudflare Worker gateway

## Current Preview routing

- Public storefront: `pc-faster-storefront-preview`.
- Static frontend: Workers Static Assets binding `ASSETS`.
- API service binding: `API` → `pc-faster-store-preview-api`.
- Database: API Worker's D1 binding → `pc-faster-store-preview-db`.
- `/api/*` and `/sanctum/*` requests pass through the gateway to the API Worker.
- Other browser routes use the SPA fallback. JPG and WOFF2 assets are served directly through Static Assets.

## Frontend/API contract

- Frontend uses same-origin `/api/v1`.
- Public bootstrap retrieves categories, paginated verified products and storefront data.
- Storefront API returns store profile, bank-transfer settings, active banners, published pages, active navigation rows and shipping methods.
- Public product APIs exclude demo products; checkout independently rejects demo products and recalculates price/stock.
- Product responses include images, specifications, variants, warranties and stock aggregates when those D1 records exist.
- Wishlist writes synchronize for signed-in customers. The cart itself remains browser-local until checkout.

## Session and security

- `/sanctum/csrf-cookie` remains as a compatibility route for the frontend client.
- Admin/customer sessions are handled by the Worker with separate session cookies.
- Unsafe writes require CSRF token validation, an authenticated session and the corresponding permission.
- First-owner bootstrap additionally verifies Cloudflare Access JWT.
- Production resources are not shared with Preview.

## Data and UI limitations

- Preview has no verified public products yet; all 43 existing products are marked demo.
- D1 has no published homepage sections, active banners, published CMS pages or navigation rows.
- Admin UI currently exposes overview, basic product management, categories and panel preferences only.
- Navigation/Footer and editorial service/gallery data still have local frontend definitions.
- Product image upload, full specs/variants/warranties/stock editors and a persistent server-side cart are incomplete.

## Deployment and verification

GitHub Actions runs Worker tests, Preview HTTP smoke tests, TypeScript and production build checks, generates/commits the exact asset manifest, tests the new local build in Chromium and separately tests the currently deployed Preview. It does **not** deploy a new Worker version or activate its assets.

Active Preview Storefront Worker v32:
- Version ID: `e573651e-670d-46cb-9606-cd5b7e7c1c73`.
- Deployment ID: `deea6b8d-0578-4913-bc68-275299472824`.
- 100% traffic.
- Annotation commit: `898758756379dd04a6639b2598e3d59cc7117e4d`.

Active Preview API Worker:
- Version ID: `5af297eb-c08f-47e2-a9d3-79409e4e7bd2`.
- Deployment ID: `fc762493-6c26-47f8-a147-e1f154cf45d1`.
- 100% traffic.

These deployments are older than the current development changes. Do not call source fixes deployed until a new Preview version is activated and verified.
