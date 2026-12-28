# Frontend preservation and migration boundary

## Authority

The original repository `i-mahdi2002/pc-faster` is the visual and interaction reference. The Cloudflare edition must retain its RTL layout, typography, colors, responsive composition, component order and established shopping interactions. Changes to data loading, API mapping, security, correctness and stale placeholder content are allowed; visual redesign is not.

## What changed during migration

The frontend was not left byte-for-byte unchanged. The following integration files were deliberately adapted for the Cloudflare Worker/D1 runtime:

- `frontend/src/App.tsx`: lazy routes, public catalog bootstrap, settings/banner/page hydration, timeout/error handling and pagination.
- `frontend/src/data/index.ts`: server-hydrated catalog and storefront state.
- `frontend/src/lib/api/client.ts`, `auth.tsx`, `store.tsx`: Worker API, customer/admin sessions and wishlist integration.
- `frontend/src/admin/AdminPage.tsx`: Worker-backed product/category/preferences operations.
- `frontend/src/pages/CartPage.tsx`, `ProductPage.tsx`, `ShopPage.tsx`: live product fields, price calculations and accurate catalog states.
- `frontend/src/components/layout/Header.tsx`, `Footer.tsx`, `HomePage.tsx`: live store settings/banners and removal of known demo/placeholder content.

The main visual styling and CSS design tokens were not redesigned as part of this migration. Functional changes must continue to be checked against the original pages at both desktop and mobile widths.

## Live data boundary

The public catalog is loaded from `/api/v1/categories` and paginated `/api/v1/products`. Store profile, bank-transfer settings, published homepage sections, active banners, published content pages and active shipping methods are provided by `/api/v1/storefront`.

Demo products are intentionally excluded from public endpoints. If the Preview database has no verified products or published homepage sections, the public UI must show an honest empty state rather than silently falling back to local demonstration data.

## Known static or incomplete content

The migration is not yet a fully CMS-managed storefront:

- Main navigation and mobile quick navigation still originate from local frontend definitions; D1 navigation rows are currently empty and a complete admin navigation editor/API is not implemented.
- Footer text, legal links and footer columns remain local definitions. Contact data and social links are not shown unless configured.
- Services and gallery source data are still local definitions; they must not be presented as verified services or completed customer projects without review and a management flow.
- The admin UI currently exposes overview, products, categories and panel preferences. Other Worker API modules are not yet full admin screens.
- The product editor does not yet manage uploaded images, technical attribute values, variants, warranties or inventory quantities.

These items are tracked as incomplete and must not be described as fully manageable.

## Validation

The CI workflow runs Worker tests, Preview HTTP smoke tests, TypeScript checking, a Vite production build, asset/SPA checks and a browser test against the currently deployed Preview URL. The workflow currently does **not** deploy the newly built Worker or assets. A green build therefore does not prove that the latest source is live on Cloudflare. Verify the active Worker version and its source commit separately before calling a Preview fix deployed.

## Acceptance rule

Never claim the full migration is complete until the original store's public routes and interactions, every enabled admin module, authenticated writes, data persistence and the deployed Preview version have been tested. Production must remain separate from this branch and Preview environment.
