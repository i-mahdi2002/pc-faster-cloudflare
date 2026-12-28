# PC FASTER administrator panel

The admin panel is served at `/admin` by the Cloudflare storefront Worker. The legacy hash route `/#/admin` remains supported. The admin app does not render the public storefront header or footer.

## UI fidelity

The migration uses the original panel from `i-mahdi2002/pc-faster` as its source of truth. The two primary UI files were verified against the `main` branch of that repository:

- `frontend/src/admin/AdminPage.tsx` — original source SHA: `047bc11d1c03d6edb6584dfad450405f0e503bba`; Cloudflare version after Worker terminology and TypeScript corrections: `95d1ebc2ef94fdf6f80a0ddaa2549ea9afabd3da`.
- `frontend/src/admin/admin.css` — source and Cloudflare SHA remain identical: `57904f2d2b0915bdaa643c2daf7ebc2ccca465d6`.

The layout, styles, RTL structure, responsive behavior, menu, cards, tables, editors and modal patterns are kept from the source. Only misleading Laravel/Sanctum wording was adjusted to describe the Cloudflare Worker session and API accurately; no visual redesign was made.

The source repository was checked for an alternate Blade dashboard as well: `backend/resources/views` contains only Laravel's default welcome view, and `backend-source/resources/views` is absent. The React files above are therefore the actual admin UI source in the legacy project; there is no separate Blade admin screen to copy.

## Authentication and authorization

- Administrator sessions are issued by the API Worker and stored in the `pcf_session` HttpOnly cookie.
- Customers and administrators can change their own password through `POST /api/v1/account/password`; the endpoint validates the current password, stores a PBKDF2 hash, checks CSRF, and revokes other active sessions while retaining the current session.
- The storefront account profile and the administrator panel's **امنیت حساب** screen use this same authenticated endpoint. Password reset without the current password requires a separate verified-email recovery flow and is not exposed as an unauthenticated shortcut.
- `/sanctum/csrf-cookie` is retained as a compatibility URL for the existing frontend API client. It issues the `XSRF-TOKEN` cookie; unsafe requests must also send `X-XSRF-TOKEN`.
- Permissions are checked in the Worker against the D1 role/permission tables. Hiding a menu item is not an authorization boundary.
- The current system roles are `super-admin`, `catalog-manager`, `order-manager`, `inventory-manager`, and `content-manager`.

## UI modules currently connected

- Overview: live catalog/product/category information.
- Products: server-side list, search, pagination, create, update and archive.
- Categories: server-side category tree, create, update and delete.
- Panel preferences: personal preferences and permission-gated global preferences.

These are the modules the original AdminPage exposes as working screens. The other menu entries remain visibly locked placeholders, matching the source panel rather than pretending that their controls are already implemented.

## Additional Worker API modules

The Cloudflare API Worker also contains permission-protected endpoints for orders, inventory, customers, reviews, coupons, banners/content pages, administrators/roles, summary reports, brands and store settings. Those server endpoints do not mean the corresponding full admin screens are already available in the original UI. They can be surfaced in a later UI implementation without changing the existing panel design.

## Security and regression tests

All admin write operations require an authenticated session, the matching CSRF cookie/header pair and the relevant permission. This includes product and category create/update/archive/delete, panel preference writes, brand writes/deletion, order status changes, inventory changes, customer updates, review moderation, coupon writes/deactivation, banner/content writes/archive, administrator role assignments and global store settings.

Regression tests are in `worker/tests/admin-csrf.test.mjs` and run in GitHub Actions using Node's built-in test runner. They verify that category/product create-update-delete and personal preference writes are rejected with HTTP 419 when CSRF is absent, without writing to D1.

## Initial administrator

No admin user should be assumed to exist. The first Super Administrator is provisioned only through the one-time bootstrap protected by the Worker secret. Do not put that secret in the repository, frontend bundle, README or chat output. Do not use a fixed default password or the AI Agent identity by assumption.

## Remaining scope and acceptance

- Product image upload, variant/warranty editing, brand editor, granular content editing and advanced reports need dedicated UI flows.
- Some extra admin APIs already exist but their full UI screens have not yet been surfaced.
- R2 media upload cannot be enabled until R2 is activated.
- Full authenticated browser acceptance requires a provisioned Super Administrator account. Until then, automated regression tests and production build checks do not prove the complete sign-in and editor flows end to end.
