# PC FASTER administrator panel

The admin panel is a separate protected route at `/admin` on the Cloudflare storefront. The legacy hash route `/#/admin` remains supported. It retains the existing PC FASTER Admin Foundation styling and does not share the public storefront header/footer.

## Server-side roles
- `super-admin`
- `catalog-manager`
- `order-manager`
- `inventory-manager`
- `content-manager`

## Permission identifiers
`products.manage`, `categories.manage`, `brands.manage`, `orders.manage`, `payments.manage`, `inventory.manage`, `customers.manage`, `reviews.manage`, `discounts.manage`, `content.manage`, `reports.view`, `admins.manage`, `roles.manage`, `settings.manage_global`.

## Connected modules
- Overview and current catalog-backed information.
- Products: server-side list/search/create/update/archive.
- Categories: server-side tree and CRUD.
- Preferences: per-admin preferences and permission-gated global preferences.
- Orders: list/detail/status changes; payment cannot be marked as successful without a verified successful gateway record.
- Inventory: list and stock adjustment with movement logs.
- Customers: list/detail and activation state.
- Reviews: moderation status.
- Discounts: coupon creation/list/deactivation.
- Content: banner and page creation/listing.
- Analytics: live database summary.
- Administrators and roles: role assignment and permission inspection/update.

The Worker enforces each permission. Hiding a menu item is not an authorization boundary.

## Initial administrator
No admin user has been inserted. The first Super Administrator must be provisioned through a one-time bootstrap protected by a Worker secret. Do not use a fixed default password, a public README credential or the AI Agent identity by assumption.

## Remaining UI scope
- Product image upload, variant/warranty editing, brand editor, granular content editing and advanced reports require additional UI work.
- R2 media upload cannot be enabled until R2 is activated.
- Live authenticated panel acceptance testing requires the first admin account.
