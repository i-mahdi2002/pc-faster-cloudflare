# امنیت

## احراز هویت
- نشست مدیر و مشتری باید با نام کوکی مجزا صادر شود.
- مقدار خام Session Token فقط در کوکی HttpOnly نگهداری می‌شود؛ SHA-256 آن در D1 ذخیره می‌شود.
- رمز عبور با PBKDF2-HMAC-SHA256 و salt تصادفی هش می‌شود؛ plaintext هرگز ذخیره نمی‌شود.
- ورود ناموفق باید محدودسازی نرخ بر اساس شناسه و IP داشته باشد.

## CSRF و CORS
- عملیات غیر GET نیازمند XSRF Cookie و هدر X-XSRF-TOKEN هستند.
- CORS فقط originهای مشخص Production/Preview و localhost توسعه را می‌پذیرد.
- Credentials فقط به origin مجاز ارسال می‌شوند.

## داده و API
- SQL با bind parameter؛ ورودی‌ها validate و محدود شوند.
- خروجی خطای عمومی نباید Query یا stack trace داشته باشد.
- Permission در سرور و برای هر route بررسی شود.
- عملیات checkout باید سمت سرور مبلغ را محاسبه کند و idempotency key داشته باشد.
- اطلاعات پرداخت موفق فقط پس از webhook معتبر و verify شده از درگاه ثبت می‌شود.

## انتشار
- Secret در فایل Git، مستندات عمومی یا متغیر Vite قرار نگیرد.
- Public بودن repo به معنی ممنوعیت قراردادن .env، token یا داده شخصی است.
- R2/Pages/Worker Secrets باید مستقل از AI Agent باشند.
