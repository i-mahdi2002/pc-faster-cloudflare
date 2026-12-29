# PC FASTER — Cloudflare Preview Storefront

PC FASTER is a Persian RTL ecommerce storefront. The original repository `i-mahdi2002/pc-faster` is the visual/interaction reference; this repository adapts its data and session layers to Cloudflare Workers and D1. All work in this branch targets Preview only.

## Architecture

- **Frontend:** React, TypeScript, Vite and Tailwind CSS.
- **Runtime:** Cloudflare Workers + Workers Static Assets.
- **Database:** Cloudflare D1.
- **Storefront worker:** `pc-faster-storefront-preview`.
- **API worker:** `pc-faster-store-preview-api`.
- **Preview database:** `pc-faster-store-preview-db`.
- **Source repository:** `i-mahdi2002/pc-faster-cloudflare`, branch `cloudflare-development`.

The storefront Worker serves the versioned static asset bundle and forwards `/api/*` and `/sanctum/*` to the Preview API Worker through a service binding. The `/sanctum/csrf-cookie` path is a compatibility endpoint; authentication and authorization are implemented by the Worker.

## Public catalog and demo data

- Public product list and product-detail endpoints exclude rows marked `is_demo=1`.
- Demo products remain available only for administrator development and must not be changed to verified merely to fill the public catalog.
- A product becomes public only when it is explicitly marked non-demo, active, linked to an active category and has verified commercial data.
- The storefront loads categories and paginated products from the public API.
- Product list/detail data includes images, specifications, variants, warranties and inventory aggregates when those records are configured in D1.
- If no verified products are published, the shop shows an honest empty state. If no homepage sections are published, the homepage displays a neutral management notice rather than local sample sections.

## Preview data requirements

The Preview database must be configured before this environment can represent a working shop. Do not invent product names, specifications, SKU, prices, stock, images, customer reviews, phone numbers, addresses, bank information or shipping prices.

The migration audit found the following current data state:
- 43 product records, all marked demo; zero verified public products.
- 16 active categories and 23 active brands.
- 43 image records, but no product attributes, variants or warranties.
- No saved store profile or bank-transfer settings.
- Three banners, all inactive; four CMS pages, none published.
- No D1 navigation rows.
- One active coordination-only shipping method (`quote`) with zero displayed price; it is not a claim of free shipping.
- No orders or active sessions at the time of the audit.

The public shop being empty is therefore expected from the current data state; it is not proof of an image/CDN failure.

## First Owner setup

1. Open Preview and visit `/admin/setup`.
2. Complete the Cloudflare Access email one-time password challenge for the configured Owner identity.
3. Enter the Owner display name and choose a password of at least 16 characters.
4. Sign in at `/admin`.

The setup page and bootstrap API are protected by Cloudflare Access. The API independently verifies the signed Access JWT before creating the first Super Admin and only permits one successful bootstrap. Do not share the password or any Access assertion in Git or chat. Owner creation must not be assumed until the protected setup form has succeeded.

## Current administrator UI coverage

The current React admin interface has working screens for:
- Overview.
- Basic products list/search/pagination, create, update and archive, including the explicit demo/verified checkbox.
- Categories: view, create, update and protected delete.
- Personal and permission-gated global panel preferences.

The sidebar also shows other modules, but the following screens are not yet complete in the frontend: orders, inventory, customers, reviews, discounts, content management, analytics and administrator/role management. The Worker has permission-protected API routes for many of these areas; API availability does not mean the UI workflow is complete.

The product editor does not yet provide full image upload/order management, attribute/specification editing, variant and warranty management, brand selection or inventory quantity editing.

## Store profile, checkout and content management

The API has protected endpoints for store profile/bank-transfer settings, homepage sections, banners, CMS pages, and shipping methods. The current admin UI does not yet expose all of these management screens. In particular:
- No store profile or bank-transfer data is currently configured in Preview.
- Checkout is expected to remain blocked until valid account-holder and card/IBAN information are configured.
- The active payment method is manual bank transfer with receipt upload; the online gateway remains disabled.
- Shipping must be configured with real prices and descriptions; the initial `quote` method is coordination-only.
- Published CMS pages and active banners are served publicly. No local homepage mock sections are used as fallback.

Main navigation and mobile quick navigation, Footer columns/legal links, and the editorial service/gallery data still have local frontend definitions. They are **not yet fully manageable from the admin UI**. Do not claim that every storefront element is CMS-managed until the navigation/Footer/service/gallery management flows are completed.

## Development and verification

From `frontend/`:

```bash
npm ci
npm run typecheck
npm run build
```

Worker regression tests:

```bash
node --test worker/tests/*.test.mjs
```

GitHub Actions runs Worker tests, Preview HTTP smoke tests, TypeScript typecheck, production build, asset/SPA checks and a browser test. The browser test currently opens the already deployed Preview URL.

**Important deployment limitation:** the workflow builds the frontend, generates the asset manifest and commits the build output, but does not deploy a new Worker version or activate the just-built assets. A green CI run does not mean the latest source is live on Cloudflare. Verify the active Worker version/source annotation independently before reporting a deployed fix.

## Environment boundary

- Work on `cloudflare-development` and Preview Workers/D1 only.
- Never point Preview at Production D1.
- Do not publish Preview test accounts, demo products or unverified content to Production.
- Keep API tokens and Worker secrets in Cloudflare Secrets/GitHub Actions Secrets; never commit them.

## Developer entry points

- Start with `docs/AI_DEVELOPMENT_GUIDE.md` (rules, architecture, status).
- Deployment steps: `docs/DEPLOYMENT.md`. Tests: `docs/TESTING.md`. Schema: `docs/DATABASE.md`.
