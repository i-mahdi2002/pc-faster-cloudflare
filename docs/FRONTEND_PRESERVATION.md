# Frontend preservation contract

The original PC FASTER frontend is the design authority. No redesign or visual changes are allowed unless the user explicitly authorizes them.

## Source preservation

- `frontend/src/**` on `cloudflare-development` was compared with the original snapshot in `main`.
- No frontend source file differences remain.
- The only additional path under `frontend/ ` is the generated production artifact `frontend/dist/index.html`.
- Original React pages, components, styles, local images, type definitions and data-provider source remain unchanged.

## Preserve

- RTL direction, component order, Hash Router and existing paths.
- Brand palette, typography, Vazirmatn fonts, text scale, spacing and border radii.
- Local images, product cards, gallery order, filters, animations and interactions.
- Existing cart/account/admin layout and copy.

## Hosting/API integration

The Vite build uses same-origin `/api/v1`. The deployed storefront gateways forward `/api/*` and `/sanctum/*` to separate API Workers. This integration is implemented in the Cloudflare gateway, not by editing React pages/components.

The original local data provider remains active in the frontend. The public D1 APIs exist at the same origin, but dynamic catalog hydration was intentionally not added because it would require changing the frontend data layer.

## TypeScript baseline

The original source reports four TypeScript diagnostics in `AdminPage.tsx`, `SectionsA.tsx`, `FilterableProductGrid.tsx` and `store.tsx`. They are left visible and unchanged; CI treats the typecheck as a non-blocking diagnostic while requiring the Vite production build to complete.

## Visual acceptance

No claim of pixel-perfect browser verification is made until the site is opened and compared at mobile and desktop widths. Required pages: Header, Home, Shop, Product Detail, Cart, Checkout, Account and Admin.
