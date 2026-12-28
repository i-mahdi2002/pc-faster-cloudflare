# معماری PC FASTER Cloudflare

## اجزای مستقل
- `frontend/`: برنامه React 19 + TypeScript + Vite + Tailwind؛ طراحی موجود حفظ می‌شود.
- `worker/src/index.js`: API روی Cloudflare Workers.
- `pc-faster-store-db`: D1 محیط Production.
- `pc-faster-store-preview-db`: D1 محیط Preview.
- `pc-faster-store-api`: Worker محیط Production.
- `pc-faster-store-preview-api`: Worker محیط Preview.
- R2 برای تصاویر و فایل‌های بارگذاری‌شده در نظر گرفته شده؛ تا فعال‌سازی R2 باکت ایجاد نشده است.

## مرزهای امنیتی
- هیچ Binding یا Database مشترکی با AI Agent وجود ندارد.
- احراز هویت مدیر و مشتری باید نشست‌های جدا داشته باشد.
- مجوزها همیشه سمت Worker کنترل می‌شوند؛ قفل‌کردن دکمه در UI امنیت محسوب نمی‌شود.
- اطلاعات پرداخت فقط پس از اعتبارسنجی درگاه قابل موفق اعلام‌شدن است.
- Production نباید از داده تست Preview استفاده کند.

## جریان درخواست
Browser → Worker API → D1. فایل‌ها پس از فعال شدن R2 به مسیر object storage می‌روند و فقط metadata آن‌ها در D1 نگهداری می‌شود.

## قرارداد تغییر معماری
هر تصمیم مؤثر بر مسیر داده، مجوز، مدل دیتابیس یا شکل پاسخ API باید در همین پوشه مستند شود. تغییر یک endpoint باید هم‌زمان در تست قرارداد API و مصرف‌کننده فرانت‌اند منعکس شود.
