# پنل مدیریت PC FASTER

پنل مدیریت یک برنامه محافظت‌شده در مسیر `#/admin` است و نباید با Header/Footer عمومی storefront ترکیب شود.

## نقش‌ها و Permissionها
نقش‌های پایه: super-admin, catalog-manager, order-manager, inventory-manager, content-manager. نقش‌ها در DB تعریف شده‌اند و مجوز نهایی همیشه در Worker کنترل می‌شود.

Permissionهای اصلی:
- products.manage, categories.manage, brands.manage
- orders.manage, payments.manage, inventory.manage
- customers.manage, reviews.manage, discounts.manage
- content.manage, reports.view, admins.manage, roles.manage
- settings.manage_global

## دامنه ماژول‌ها
Overview, Products, Categories, Brands, Orders, Inventory, Customers, Reviews, Discounts, Content/Banners, Analytics/Reports, Admins/Roles, Settings.

## الزامات
- صفحه‌بندی و جستجوی سروری برای فهرست‌ها.
- تأیید کاربر برای عملیات مخرب و Audit Log برای تغییرات مدیریتی.
- نمایش وضعیت واقعی Loading/Empty/Error.
- هیچ آمار یا اطلاعات مالی ساختگی نمایش داده نشود.
- ایجاد اولین Super Admin فقط از راه bootstrap یک‌بارمصرف و امن انجام شود.
