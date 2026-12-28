# قرارداد API v1 — Cloudflare Worker

Base path: `/api/v1`. Responses are JSON unless a receipt or another file is returned. Validation errors must be clear and must not expose SQL, stack traces or secrets.

## Public storefront

- `GET /health` or `GET /healthz`
- `GET /categories`
- `GET /products?q=&category=&brand=&min_price=&max_price=&in_stock=&on_sale=&sort=&page=&per_page=`
- `GET /products/{slug}`
- `GET /storefront`

The product list is paginated (maximum 60 records per page), filters active products and categories, and excludes `is_demo=1`. Public product records include price, comparison price, product images, brand/category, technical attribute values, active variants with variant-specific stock, active warranties and aggregate available stock when those records exist.

The storefront response includes public `store_profile` and `homepage_sections` settings, active banners, published content pages, active navigation rows and active shipping methods. Empty or unpublished records must not be replaced with mock marketing content in the public frontend.

## Authentication and compatibility paths

- `POST /auth/login`, `GET /auth/me`, `POST /auth/logout` — administrator session.
- `POST /customer/register`, `POST /customer/login`, `GET /customer/me`, `POST /customer/logout` — customer session.
- `GET /sanctum/csrf-cookie` — compatibility path used by the existing frontend API client; this is implemented by the Worker and does not mean Laravel/Sanctum is running.
- Customer routes include addresses, wishlist, notifications and orders.
- `POST /account/password` changes the authenticated account password after current-password validation and CSRF verification.

## Administrator APIs

- `GET|POST /admin/products`; `PUT|DELETE /admin/products/{id}`.
- `GET|POST /admin/categories`; `PUT|DELETE /admin/categories/{id}`.
- Additional protected routes exist for brands, orders/status, inventory, customers, reviews, coupons, banners, content pages, roles/admins, report summaries, global store settings, homepage sections and shipping methods.

The existence of a Worker endpoint does not imply a corresponding complete admin UI screen. See `docs/ADMIN_PANEL.md` for current frontend coverage.

### Product write contract

Every create/update request must explicitly send:
- `is_demo: boolean` — required; the API rejects a missing/non-boolean value with HTTP 422.
- `category_id`, `name`, `slug`, `sku`, `price_toman`, `status`.
- Optional fields include brand, model, short/long description, comparison price and featured flag.

A verified public item must be reviewed before sending `is_demo: false`. Never use this flag solely to make demo rows appear in the storefront.

## Commerce rules

- The API recalculates unit price using current `price_toman`, valid variant and warranty deltas, coupon eligibility and server-configured shipping charges.
- `compare_at_price_toman` is a display/list reference and must not be added as a checkout charge.
- Available inventory is `quantity - reserved_quantity`; reservations are validated and written atomically by the API.
- Payment remains pending until a valid receipt is approved or a configured online payment provider confirms payment. A pending/unconfigured gateway is not paid.
- Customer access to addresses, wishlist, orders and notifications is scoped to the current customer session.

## Status codes and security

- 401: unauthenticated.
- 403: authenticated but missing permission.
- 409: business conflict such as stock/status conflict.
- 419: CSRF validation failure.
- 422: input validation failure.
- 429: rate limit.

All unsafe admin/customer writes require a valid session, the matching XSRF cookie/header pair and the relevant permission. SQL uses bound parameters.
