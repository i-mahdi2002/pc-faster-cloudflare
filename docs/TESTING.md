# Testing strategy and observed results

## Automated CI

- Locked dependency installation: required.
- TypeScript check: diagnostic only and currently non-blocking because the original untouched source has four known diagnostics:
  - `src/admin/AdminPage.tsx`: product status string type mismatch.
  - `src/components/sections/SectionsA.tsx`: unused `gaming` variable.
  - `src/components/ui/FilterableProductGrid.tsx`: unused `filtersOpen` state.
  - `src/lib/store.tsx`: DOM/Node timeout type mismatch.
- Vite production build: required and passed in GitHub Actions run `52273947797`.
- Preview `frontend/dist/index.html` artifact commit: passed in the same run.

## Cloudflare deployment checks

Verified through Cloudflare account resource APIs:
- Production and Preview gateway Workers exist and each has a 100% deployment.
- Preview gateway Service Binding `API` targets `pc-faster-store-preview-api`.
- Production gateway Service Binding `API` targets `pc-faster-store-api`.
- Preview/Production API Workers each bind to their matching D1 database.
- Both gateway workers.dev subdomains are enabled.
- Both D1 databases contain 43 tables.
- Preview seed data counts: 16 categories, 23 brands, 43 demo products, 10 approved reviews, 3 banners, 4 published content pages, 5 inactive demo reviewer accounts, 0 orders.

## Not yet independently verified

This execution environment could not resolve/open the public workers.dev host through the browser/terminal tools. Therefore the following are not marked passed:
- Browser rendering of the storefront and visual regression.
- Live request to `/healthz` and the public API endpoints from an external browser.
- Admin sign-in (no Super Admin account is provisioned).
- Customer account, checkout, payment and shipping end-to-end flows.

## Manual acceptance URLs

- Preview storefront: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev
- Preview health: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/healthz
- Preview categories: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/api/v1/categories
- Preview products: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/api/v1/products
- Production storefront: https://pc-faster-storefront.mmqb2002-04f.workers.dev

A JSON response from `/healthz` with `storefront: "ok"` and `api: "ok"` confirms the gateway-to-API path. For a live browser, open the Preview storefront URL and verify images, typography, RTL, navigation, product grid and mobile layout.
