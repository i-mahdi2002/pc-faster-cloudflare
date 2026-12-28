# PC FASTER migration audit

Audit date: 2026-12-29  
Baseline repository: `i-mahdi2002/pc-faster` (`main`)  
Cloudflare repository: `i-mahdi2002/pc-faster-cloudflare` (`cloudflare-development`)  
Initial Cloudflare source snapshot: `e7b1391b12b6dd8f86c23acd76fa6088486d4f65`

## Scope and method

This audit compares the original frontend baseline with the Cloudflare migration, reads the current React/Worker/D1 integration, inspects Preview data using read-only D1 queries, and checks the actual active Worker deployments. It does not modify Production resources or publish any demo/test data.

The initial source import preserved the content of `frontend/package.json`, `frontend/src/App.tsx` and `frontend/src/main.tsx` at import time. The later Cloudflare branch is not a byte-for-byte copy: the integration/data/auth/admin files were deliberately changed. Main page visual components were mostly retained, while the data layer, product/cart/account interactions and parts of the Header/Footer were adapted for the Cloudflare runtime.

## Confirmed root causes

### 1. Public catalog empty by design — data-state issue

At audit time Preview D1 contained 43 products and all 43 were marked `is_demo=1`. The public product queries correctly filter demo products out. Therefore the empty public catalog is explained by the database state; it is not evidence that JPG files or the CDN are broken.

The same Preview database contained 16 active categories and 23 active brands, but no verified public product. It had 43 product-image rows, zero product attributes, zero attribute values, zero variants, zero warranties and 43 base inventory rows.

### 2. Product editor/API silently classified new products as demo — fixed in source

The Worker previously treated a product as demo unless `is_demo === false`. The ProductEditor did not send `is_demo`, so products created through the current UI were stored as demo and hidden from the public store. An edit could also accidentally reclassify a verified product.

The API now requires an explicit boolean and the form exposes an explicit “demo content” checkbox. Regression tests cover omitted status, verified creation, demo creation and verified update. These changes are in the development branch only; they are not yet deployed to Preview.

### 3. Price was discounted twice in the frontend — fixed in source

The API's `price_toman` is the current selling price and `compare_at_price_toman` is the comparison/list price. The frontend used the selling price as the base price and applied the percentage discount again. Product detail/cart totals could therefore appear lower than the server's checkout calculation.

The frontend now keeps the list price and exact sale price separately and uses the exact API sale price. Variant and warranty deltas are then added once. Checkout summary strips display-only fields before sending the server order request.

### 4. Public product details were incomplete — fixed in source

The product list API did not return technical attribute values, and variant stock was hard-coded as available. The list query now returns attribute/value pairs and each variant's available stock. The separate product-detail API query was updated to return the same fields. The frontend maps specifications and actual variant stock. Preview currently has no attribute values or variants, so no artificial specifications/options are shown.

### 5. Catalog hydration only fetched the first 60 records — fixed in source

The initial hydration requested only page 1. It now follows the API pagination metadata (up to 100 pages) and reports which required endpoint failed instead of presenting a failed side as a successful empty catalog.

### 6. Storefront settings were not reflected after asynchronous load — fixed in source

The public store settings request was independent from catalog loading, but remote state was set without forcing a React render. The Header also read settings once at module load and its promo banner used local sample content. The app now re-renders after storefront hydration; Header reads managed values at render time and active promo banners are normalized from the API response. Store profile keys are mapped from the Worker schema (`store_name`, `support_phone`, `support_email`, etc.) into the frontend settings shape.

### 7. Local placeholder content was being presented as live store content — corrected in source

The homepage previously fell back to the local demonstration `homepageSections` array when no server sections were published. It now uses only published remote sections and shows a neutral management notice when none exist. Known sample phone numbers, address, email, WhatsApp and social links were removed from defaults; blank contact fields are hidden. Placeholder trust badges and the “demo phase” footer label were removed. The false shop/product warnings that claimed the live API did not exist were corrected.

### 8. Broken customer login destination — fixed in source

Header login links pointed to `/login`, but the application route is `/account`. Those links now target the existing account route.

### 9. Admin copy described the old Laravel backend — corrected in source

Several admin labels claimed authorization ran through Laravel/Sanctum or said APIs were missing, although the current backend is a Cloudflare Worker and several extra API modules exist. UI copy now describes Worker/D1 sessions/permissions and distinguishes “API exists” from “admin screen not implemented.”

## Preview database snapshot

Read-only queries at audit time reported:

| Resource | Current Preview state |
|---|---:|
| Products | 43 total; 43 demo; 0 verified |
| Categories | 16 active |
| Brands | 23 active |
| Product images | 43 |
| Attributes / attribute values | 0 / 0 |
| Product variants / warranties | 0 / 0 |
| Base inventory rows | 43 |
| Variant inventory rows | 0 |
| Store settings rows | 0 |
| Banners | 3 total; 0 active |
| CMS pages | 4 total; 0 published |
| Navigation items | 0 |
| Shipping methods | 1 active coordination-only method |
| Orders | 0 |
| Carts / cart items | 0 / 0 |

There is no store profile or bank-transfer configuration. Checkout should remain blocked until the authorized Owner enters valid business, payment and shipping information. Never invent these values or reclassify demo items as verified to populate the shop.

## Remaining incomplete work

- **Admin UI coverage:** only overview, basic products, categories and panel preferences are working screens. Orders, inventory, customers, reviews, discounts, content, analytics and administrator/roles are not complete frontend modules, even where Worker endpoints exist.
- **Product management depth:** full image upload/order, specification editor, variants, warranties, stock editor and brand selector are incomplete.
- **Navigation:** Header and mobile quick navigation still use local definitions. The D1 navigation table is empty, and a complete admin navigation CRUD workflow is not implemented.
- **Footer/editorial content:** Footer columns/legal/about copy and service/gallery source data still have local definitions. These are not fully CMS-managed.
- **Cart persistence:** the shopping cart is still browser-local; cross-device D1 cart persistence is not implemented.
- **Authenticated acceptance:** the Owner bootstrap and real administrator login/write workflows need an authorized browser acceptance test. Do not assume the initial Owner has been created.
- **Timeout incident:** Cloudflare telemetry previously showed successful public category/product requests and no matching recent public 5xx in the inspected window. This does not prove the user's regional network path is healthy. The current source gives each public request a 15-second timeout and reports its endpoint; a true reproduction from the user's session is still needed before claiming the reported delay is resolved.
- **Build/deploy pipeline:** GitHub Actions currently tests, builds, generates/commits the asset manifest and tests the currently deployed Preview URL. It does not activate the new Worker version/assets. A passing CI run does not mean the branch source is live.

## Active deployment boundary at audit time

- Storefront Worker: Preview v32, version `e573651e-670d-46cb-9606-cd5b7e7c1c73`, deployment `deea6b8d-0578-4913-bc68-275299472824`, 100% traffic. Its annotation references commit `898758756379dd04a6639b2598e3d59cc7117e4d`.
- API Worker: active version `5af297eb-c08f-47e2-a9d3-79409e4e7bd2`, deployment `fc762493-6c26-47f8-a147-e1f154cf45d1`, 100% traffic.

The development branch contains newer fixes than those active Workers. No new deployment was made during this audit, and Production was not touched.

## Verification

The CI run after the first product-status/pagination batch completed successfully: Worker tests, Preview HTTP smoke tests, TypeScript, Vite build, assets/SPA checks and browser rendering all passed for that source build. A later CI run for the subsequent pricing/specs/settings/Header/Footer/admin-copy changes was started after these edits; its final result must be checked before release.

## Current Preview URLs

- Storefront: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/
- Admin: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/admin

Do not call the latest source changes deployed until a new Preview Worker version is uploaded, activated and checked in the browser.
