# Cloudflare D1 database design

D1 uses SQLite. The earlier Laravel/MySQL backend is the source of business-domain requirements, not a runtime dependency of the Cloudflare deployment. Migrations must be reviewed for SQLite/D1 compatibility and applied to Preview independently from Production.

## Migrations

- `0001_initial.sql`: users/sessions, roles/permissions, categories/brands/products, product images/attributes, warehouses/inventory, carts, orders/order items, payment/receipts, shipping, coupons, reviews, content, settings, notifications and audit logs.
- `0002_commerce_extensions.sql`: commerce additions including product warranties and order idempotency support.
- `0003_demo_data_flag.sql`: explicit `is_demo` flag used to prevent sample catalog records from appearing publicly or being purchased.

## Data rules

- Money is stored as integer Toman; do not use floating-point amounts.
- `products.price_toman` is the current selling price. `compare_at_price_toman` is a reference/list price, not an additional checkout charge.
- `is_demo=1` identifies Preview/sample products. Public catalogue and checkout both exclude these records.
- An admin product write must explicitly provide a boolean `is_demo`; absence is rejected instead of silently defaulting to demo.
- Available stock equals `quantity - reserved_quantity`. Variant-specific stock uses `inventories.variant_id`; base stock uses `product_id` with no variant.
- Product specifications are stored as links from `product_attribute_values` to `attribute_values` and `attributes`.
- Order rows keep snapshots of customer, product, SKU and pricing data as required for historical consistency.
- Order/payment state are separate. A pending receipt is not a successful payment.
- Product/category records with dependencies should be archived or protected from deletion.
- All customer-owned rows must be scoped by authenticated `user_id`.
- SQL parameters must use prepared/bound values.

## Preview/Production separation

The same migration set is maintained across separate databases. Preview-only demo data, users, receipts or orders must never be copied into Production. Before the store is public, verify the product name, SKU, specs, stock, price, image rights, store profile, banking information and real shipping prices.

## Audit snapshot (2026-12-29)

Preview had 43 product rows, all demo; 16 active categories; 23 active brands; 43 image rows; zero attributes, attribute values, variants and warranties; 43 base inventory rows and zero variant inventory rows. No store profile/payment settings, active banners, published CMS pages, navigation rows or orders were present. This explains why the public catalogue and home page are empty by design.
