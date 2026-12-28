# استقرار و محیط‌ها

## منابع Cloudflare
| Environment | Worker | D1 |
|---|---|---|
| Production | pc-faster-store-api | pc-faster-store-db |
| Preview | pc-faster-store-preview-api | pc-faster-store-preview-db |

هر دو D1 در jurisdiction=eu ایجاد شده‌اند. Workerها فقط به دیتابیس محیط خود Binding دارند.

## محدودیت‌های فعلی
- ساخت Pages project متصل به GitHub با خطای داخلی نصب Cloudflare Pages Git integration برگشت خورد؛ اتصال GitHub App باید در داشبورد مجدداً متصل/نصب شود.
- R2 هنوز برای حساب فعال نشده است؛ هیچ باکت یا اشتراک پولی ایجاد نشده.
- دامنه اختصاصی متصل نشده و انتشار storefront هنوز انجام نشده است.

## انتشار
قبل از Deploy:
1. تست و typecheck/build را اجرا کنید.
2. migrationها را فقط روی Preview اعمال و صحت schema را تأیید کنید.
3. API و CORS را با URL واقعی Preview آزمایش کنید.
4. تست مرورگر و RTL را اجرا کنید.
5. پس از تأیید، همان migrationها را به Production منتقل کنید.
6. Secretها را فقط از Worker secret store ثبت کنید.
