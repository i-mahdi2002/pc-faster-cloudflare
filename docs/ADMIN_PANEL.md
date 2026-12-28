# PC FASTER administrator panel

## Routes and identity

- Preview panel: `/admin`.
- First-owner setup: `/admin/setup`, protected by Cloudflare Access and restricted to the configured owner identity.
- Administrator sessions are issued by the API Worker using the `pcf_session` HttpOnly cookie.
- State-changing requests require the matching CSRF cookie/header and the relevant D1 permission.
- The `/sanctum/csrf-cookie` path is kept only for compatibility with the frontend API client. The admin runtime is a Cloudflare Worker, not Laravel/Sanctum.

The first-owner bootstrap must be completed through the protected setup route. Do not put passwords, Access assertions, bootstrap tokens or other secrets in Git or chat. Owner creation has not been confirmed by this audit.

## Admin UI actually available

The current React admin application has working screens for:

- Overview.
- Products: server list/search/pagination, create, update and archive.
- Categories: category tree, create, update and protected delete.
- Panel preferences: personal preferences and permission-gated global preferences.

The navigation also lists orders, inventory, customers, reviews, discounts, content, analytics and administrators, but those entries are not yet complete UI modules in the current frontend. They must not be described as fully manageable screens.

## Product editor limitations

The current product editor covers basic catalog fields and the explicit demo/verified status. It does not yet provide complete UI flows for:

- Multiple image upload and image ordering.
- Technical attributes/specifications.
- Product variants and variant-specific inventory.
- Warranties and default warranty selection.
- Inventory quantity/reservation management.
- Brand selection (the current editor still requires a brand identifier rather than a full selector).

The Worker has additional permission-protected API modules for brands, inventory, orders, customers, reviews, coupons, banners/content pages, administrators/roles, reports, store settings, homepage sections and shipping methods. Backend endpoint existence does not imply the corresponding UI and workflows are complete.

## Data publishing rules

- A product write must explicitly send `is_demo: true|false`.
- Demo products are not returned by the public catalog API and cannot be purchased.
- A verified product should only be published after its commercial and technical data are checked.
- The API recalculates order totals and verifies stock during checkout; frontend totals are not authoritative.

## Current Preview setup state

The migration audit found no verified public products, no saved store profile/payment settings, inactive banners, unpublished CMS pages, and no active D1 navigation rows. The single active shipping method is a coordination-only option. These records must be configured by an authorized owner before the Preview can represent a complete working storefront.

## Tests

GitHub Actions runs all Worker test files via Node's test runner, public Preview HTTP smoke tests, TypeScript checking, production build, asset/SPA validation and a browser test. The browser test is against the currently deployed Preview, not the un-deployed build generated in the same CI job. Authentication and actual admin write workflows still require an authorized browser acceptance test after owner bootstrap.
