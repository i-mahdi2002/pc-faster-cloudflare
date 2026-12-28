# PC FASTER — Cloudflare Preview Storefront

PC FASTER is a Persian RTL ecommerce storefront for PC components, gaming systems and workstation hardware. The Cloudflare project is developed and verified in an isolated Preview environment; Production resources are intentionally kept separate.

## Architecture

- **Frontend:** React, TypeScript, Vite and Tailwind CSS.
- **Store/API:** Cloudflare Workers.
- **Database:** Cloudflare D1.
- **Storefront worker:** `pc-faster-storefront-preview`.
- **API worker:** `pc-faster-store-preview-api`.
- **Preview database:** `pc-faster-store-preview-db`.
- **Source repository:** `i-mahdi2002/pc-faster-cloudflare`.
- **Development branch:** `cloudflare-development`.

The storefront worker serves a versioned **Cloudflare Workers Static Assets** bundle (including SPA route fallback) and forwards `/api/*` and `/sanctum/*` requests to the Preview API Worker through a service binding. The asset manifest for the current Preview build is tracked at `docs/preview-assets-manifest.json`; no public GitHub raw URL or private-repository token is needed at runtime.

## Preview safety and real catalog data

- Public product list and product-detail endpoints exclude rows marked `is_demo=1`.
- Existing sample products remain isolated in the Preview database for admin development, but are not published to the public catalog.
- A product must be entered and verified through the admin catalog before it can appear in the public store.
- Static sample marketing sections, sample magazine articles, placeholder service/gallery entries, sample contact numbers and fake footer badges are not used as live storefront content.
- Homepage sections, banners, CMS pages, store profile, bank-transfer details and shipping methods are loaded from the Preview API.
- If no real homepage sections are published, the storefront shows a neutral empty state and live database categories instead of hardcoded sample products.

Do not mark demo products as real merely to make the catalog look populated. Import verified product names, specifications, prices, stock and images first.

## First Owner setup

1. Open the Preview storefront and visit `/admin/setup`.
2. Complete the Cloudflare Access email one-time password challenge for `mmqb2002@gmail.com`.
3. Enter the Owner display name, choose a password of at least 16 characters, repeat it, and submit the form. Do not send the password to anyone or store it in Git.
4. Sign in at `/admin` with the Owner email and the password chosen in the setup form.

The storefront and bootstrap API use the same origin. Cloudflare Access protects both the setup page and the bootstrap endpoint. The API independently verifies the signed Access JWT (signature, issuer, application audience, validity period and exact Owner email) before it can create the first Super Admin. The password is PBKDF2-hashed with a random salt. A conditional D1 transaction allows only one successful bootstrap; the setup is permanently locked after the Owner is created. There is no manual bootstrap token or `BOOTSTRAP_TOKEN` secret. The Production Worker and database are not used by this flow.

## Admin accounts and customer accounts

After the Owner signs in:

- Use **مدیران و دسترسی‌ها** to create the two admin accounts. Passwords must be at least 16 characters. Assign only the required roles:
  - Catalog/inventory admin: `catalog-manager` + `inventory-manager`.
  - Orders/content admin: `order-manager` + `content-manager`.
- Use **مشتریان** to create the two Preview customer accounts. Passwords must be at least 10 characters.
- Customer self-registration and sign-in are also available through **حساب کاربری**.
- Administrator accounts are excluded from the customer list.

Use reserved test addresses such as `example.invalid` for Preview-only test users. Do not use real customer addresses for test fixtures.

## Store configuration and checkout

Before accepting a real Preview order:

1. In **اطلاعات فروشگاه و پرداخت**, set the store name, support phone, support email, address and business hours.
2. Enter the official bank name, account holder, card number and/or IBAN. The checkout remains disabled until a valid account holder and card/IBAN are configured.
3. In **روش‌های ارسال**, configure real shipping methods and prices. The initial `quote` method is explicitly a coordination-only option with a zero displayed charge; it is not a claim that shipping is free.
4. The active payment method is manual bank transfer with receipt upload. The online gateway option remains disabled until a real gateway is configured.
5. Customers upload a JPEG, PNG or WebP receipt (maximum 512 KiB). The receipt is stored in the Preview D1 receipt table and must be reviewed by an authorized admin.
6. Approving a receipt marks the payment successful and the order paid. Processing/shipping transitions are blocked until payment is successful.

No bank account details, shipping prices, gateway credentials or product prices should be invented.

## Content management

- **مدیریت صفحه اصلی:** JSON editor for the ordered, visible homepage section list stored in `store_settings.homepage_sections`.
- **محتوا و بنرها:** manage banners and CMS pages. Only published pages are served publicly.
- **اطلاعات فروشگاه و پرداخت:** manage public store profile and bank-transfer instructions.
- **روش‌های ارسال:** create, edit and deactivate shipping methods.
- **محصولات / دسته‌بندی‌ها / انبار / سفارش‌ها / مشتریان / دیدگاه‌ها / تخفیف‌ها / گزارش‌ها:** use the admin APIs and live D1 records.

The public footer and navigation are derived from the configured store profile and active database categories; no sample contact details or hardcoded demo links are displayed.

## Development and verification

From `frontend/`:

```bash
npm ci
npm run typecheck
npm run build
```

Worker regression tests:

```bash
node --test worker/tests/admin-csrf.test.mjs
```

The GitHub Actions workflow runs the Worker CSRF regression tests, Preview HTTP smoke tests (`/healthz`, categories, products), TypeScript typecheck and production-mode frontend build. The workflow publishes only the Preview build output.

## Environment boundary

- Work on `cloudflare-development` and the Preview Workers/D1 database.
- Do not point Preview at Production D1.
- Do not deploy Preview test accounts, sample products or unverified content to Production.
- Keep API tokens and Worker secrets in Cloudflare Secrets or GitHub Actions Secrets; never commit them.
