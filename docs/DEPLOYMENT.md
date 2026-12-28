# Cloudflare deployment

## Resources

| Environment | Storefront gateway | API Worker | Database |
|---|---|---|---|
| Preview | `pc-faster-storefront-preview` | `pc-faster-store-preview-api` | `pc-faster-store-preview-db` |
| Production | `pc-faster-storefront` | `pc-faster-store-api` | `pc-faster-store-db` |

Preview and Production use separate Workers, service bindings and D1 databases. The Preview API binds only to `pc-faster-store-preview-db`; Production resources have not been changed.

## URLs

### Preview
- Storefront: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev
- Health: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/healthz
- Categories: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/api/v1/categories
- Products: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/api/v1/products
- Storefront settings/content: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/api/v1/storefront
- First Owner setup: https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/admin/setup

### Production
- Storefront: https://pc-faster-storefront.mmqb2002-04f.workers.dev
- API: https://pc-faster-store-api.mmqb2002-04f.workers.dev

## Current Preview deployment

- API Worker version 21 is deployed and retains its D1 binding and `BOOTSTRAP_TOKEN` secret binding.
- API changes include the corrected navigation query (`navigation_items.sort_order AS position`) and active product warranty data.
- The storefront gateway uses the `ASSETS` binding and service binding `API` to `pc-faster-store-preview-api`.
- Storefront gateway version 19 (`cdb39da0-d3b6-4d8b-88b7-9636f629da27`) is deployed at 100% traffic with the latest Workers Static Assets manifest.
- The gateway version retains the `ASSETS` binding and the `API` service binding to `pc-faster-store-preview-api`.
- The live bundle includes the D1-backed storefront data hydration, signed-in wishlist synchronization and product warranty checkout mapping.
- The Preview storefront SPA route `/admin/setup` redirects to its canonical trailing-slash URL and serves the current HTML and JavaScript asset successfully.

## Preview D1 data state

The Preview database contains 16 categories, 23 brands, 43 sample products and 5 inactive demo reviewer accounts. All 43 products remain marked `is_demo=1` and are excluded from public product results and real checkout.

The sample public content was taken offline without deleting its records:
- 3 banners are inactive.
- 4 sample CMS pages are drafts.
- 10 sample reviews are pending review; none are approved.
- There are 0 public verified products, 0 active customer/admin accounts, 0 role assignments and 0 orders.
- The one existing shipping method is `quote` (coordination only, zero displayed price).
- Store settings and bank-transfer details are not yet configured.
- The one-time Owner bootstrap marker has not been set.

Do not turn sample products into real products by changing `is_demo`. Import verified names, specifications, prices, stock, variants and licensed images through the admin catalog first.

## Owner and account provisioning

The Owner account for `mmqb2002@gmail.com` has not yet been created. The bootstrap flow is intentionally one-time and requires the Owner to choose a password. Follow the private setup procedure in the root README at `/admin/setup`; never commit or disclose the `BOOTSTRAP_TOKEN` value.

After Owner sign-in, create the two Preview administrators using:
- Catalog/inventory: `catalog-manager` + `inventory-manager`.
- Orders/content: `order-manager` + `content-manager`.

Then create the two Preview customer accounts through the customer management page. Use reserved `example.invalid` email addresses for test users.

## Checkout and payment configuration

- Manual bank transfer with receipt upload is the intended initial payment method.
- The online gateway remains disabled until a real provider and its secrets are configured.
- Receipt images are stored in the Preview D1 receipt table (JPEG, PNG or WebP, maximum 512 KiB) and require admin review.
- Checkout is intentionally blocked until the store's real account holder and card number/IBAN are configured.
- Shipping must be configured with real prices before accepting real orders. Do not present the coordination-only `quote` method as free shipping.
- No bank details, shipping charges, gateway credentials or product prices should be invented.

Cloudflare R2 is not enabled. The current receipt flow uses the D1 receipt table; do not claim R2 storage is active.

## CI and verification

The latest successful GitHub Actions run is `52346601133` on `cloudflare-development`. It passed:
- 11 Worker admin CSRF regression tests.
- Preview HTTP smoke tests for `/healthz`, categories, products and `/api/v1/storefront`.
- SPA fallback and built JavaScript asset response for `/admin/setup`.
- TypeScript typecheck.
- Vite production build and Preview build artifact upload.

The CI workflow serializes Preview builds to avoid concurrent commits to `frontend/dist`.

Browser-level visual regression and a full authenticated checkout test are still outstanding. They require a normal browser session and the Owner/bank/shipping setup above.

## Release boundaries

- Continue work only on `cloudflare-development` and Preview resources.
- Never point Preview at Production D1.
- Do not seed Preview sample data into Production.
- Keep API tokens and Worker secrets in Cloudflare Secrets or GitHub Actions Secrets; never commit them.
- No custom domain has been connected.
