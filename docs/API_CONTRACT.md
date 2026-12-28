# قرارداد API v1

Base path: `/api/v1`. پاسخ‌های JSON باید پیام خطای قابل نمایش داشته باشند و جزئیات SQL یا stack trace افشا نکنند.

## عمومی
- `GET /health` یا `/healthz`
- `GET /categories`
- `GET /products?q=&category=&brand=&min_price=&max_price=&in_stock=&on_sale=&sort=&page=&per_page=`
- `GET /products/{slug}`
- `GET /brands`
- `GET /settings`

## مدیر
- `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`
- `GET|POST /admin/products`, `PUT|DELETE /admin/products/{id}`
- `GET|POST /admin/categories`, `PUT|DELETE /admin/categories/{id}`
- سایر ماژول‌ها: brands, orders, inventory, customers, reviews, coupons, banners, content/pages, admins, roles, reports, settings.
- هر عملیات حساس نیازمند نشست، CSRF و Permission متناظر است.

## مشتری
- `POST /customer/register`, `POST /customer/login`, `GET /customer/me`, `POST /customer/logout`
- `GET|POST /customer/addresses`, `PUT|DELETE /customer/addresses/{id}`
- `GET /customer/orders`, `GET /customer/orders/{id}`
- `GET /customer/notifications`, `POST /customer/notifications/read-all`

## قراردادها
- قیمت و موجودی هنگام checkout فقط از D1 خوانده شوند؛ مبلغ ارسال و تخفیف در سمت سرور محاسبه شود.
- Payment با gateway `not-configured` یا وضعیت pending به معنی پرداخت موفق نیست.
- خطاهای اعتبارسنجی 422، نشست 401، مجوز 403، تعارض موجودی/وضعیت 409، محدودیت نرخ 429.
- کوکی نشست HttpOnly/Secure/SameSite=None و CSRF double-submit با هدر `X-XSRF-TOKEN`.
