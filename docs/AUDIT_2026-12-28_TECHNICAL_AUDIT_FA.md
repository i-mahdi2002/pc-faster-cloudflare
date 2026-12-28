# گزارش ممیزی فنی — PC FASTER Cloudflare

**تاریخ بررسی:** ۲۰۲۶-۱۲-۲۸
**مخزن:** `i-mahdi2002/pc-faster-cloudflare`
**برنچ بررسی‌شده:** `backup/current-project-before-audit-20261229` (HEAD = `3d7b224` — «ci: run all Worker regression test files»)
**دامنه بررسی:** کل مخزن همین برنچ؛ بدون مراجعه به برنچ‌ها، نسخه‌ها یا گزارش‌های قبلی.

> **محدوده شواهد.** این گزارش فقط بر پایه خواندن کد و اجرای محلی (Node 22، npm، Vite) نوشته شده است.
> دسترسی به حساب Cloudflare، D1 واقعی، Cloudflare Access و نسخه‌های مستقر (Preview v32 / API v26) وجود نداشت؛
> بنابراین هر ادعایی که تنها با محیط واقعی قابل تأیید است در بخش ۷ جدا شده و «غیرقابل‌بررسی» علامت خورده است.
>
> **هیچ فایل موجود پروژه تغییر نکرد، هیچ Commit و هیچ Deployment انجام نشد.** تنها افزوده این مرحله، همین فایل گزارش است.
> (در جریان بررسی، یک Build آزمایشی Vite تولید و سپس با `git checkout`/`git clean` به‌طور کامل بازگردانده شد؛ `git status` در پایان پاک است.)

---

## ۱. خلاصه وضعیت و میزان آمادگی

| محور | وضعیت | توضیح کوتاه |
|---|---|---|
| API و منطق سمت سرور (Worker + D1) | ۷۰–۷۵٪ | دامنه وسیعی از مسیرها (محصول، دسته، سفارش، انبار، مشتری، کوپن، محتوا، مدیر، گزارش، تنظیمات) پیاده‌سازی و Permission-gated شده است |
| فرانت‌اند فروشگاه (اتصال واقعی به API) | ۵۵٪ | کاتالوگ/تنظیمات/حساب کاربری از API می‌آید؛ اما Search/فیلتر/مرتب‌سازی و ناوبری محلی و ناقص است |
| پنل مدیریت (کارکرد قابل استفاده با UI) | ۲۵–۳۰٪ | فقط ۴ بخش (نمای کلی، محصولات، دسته‌بندی، تنظیمات پنل) در UI فعال است؛ بقیه «قفل» نمایش داده می‌شوند |
| قابلیت انجام یک خرید واقعی end-to-end | ۰٪ از طریق UI | زنجیره محصول←تصویر←موجودی←روش ارسال←اطلاعات بانکی←تأیید رسید در UI قابل تکمیل نیست |
| امنیت پایه (هش رمز، Session، CSRF، Permission) | ۷۰٪ | پایه‌ها درست پیاده شده‌اند؛ ۳ نقص مجوزدهی و ۱ گیت Origin جدی باقی است |
| قابلیت بازتولید استقرار (IaC/Config) | ۱۵٪ | هیچ `wrangler` config در مخزن نیست؛ دو Gateway متناقض؛ CI روی برنچ ناموجود تنظیم شده |
| تست خودکار | ۲۰٪ | ۲۲ تست Node (CSRF/رمز/JWT/Bootstrap/پرچم demo) همه پاس؛ صفر تست برای سفارش، انبار، کوپن، رسید، ماتریس مجوز |
| مستندات در برابر کد | متناقض | README/ARCHITECTURE/DATABASE/TESTING هر یک بخشی را قدیمی یا نادرست توصیف می‌کنند |

**جمع‌بندی آمادگی:** پروژه یک **پایه پیاده‌سازی قابل‌قبول برای API** است، نه یک فروشگاه آماده بهره‌برداری. حتی اگر دیتابیس پر از داده واقعی شود، از مسیر رابط کاربری فعلی:
1. نمی‌توان برای محصول تصویر/تنوع/گارانتی ثبت کرد،
2. نمی‌توان روش ارسال و اطلاعات واریز را تنظیم کرد (لذا Checkout در UI غیرفعال می‌ماند)،
3. نمی‌توان سفارش و رسید پرداخت را بررسی/تأیید کرد.

بنابراین «خرید واقعی» در وضعیت فعلی از طریق UI امکان‌پذیر نیست؛ این نتیجه‌گیری قطعی و مستند است (بند C2).

شمارش ایرادات شناسایی‌شده: **بحرانی ۷، بالا ۱۴، متوسط ۱۶، پایین ۹** (جمع ۴۶).

---

## ۲. معماری و وضعیت واقعی اجزا

### ۲.۱ آنچه واقعاً وجود دارد

| جزء | مسیر | وضعیت واقعی |
|---|---|---|
| API Worker (D1) | `worker/src/index.js` (۱۴۹۲ خط) | هسته واقعی محصول؛ تمام منطق تجاری اینجاست |
| Gateway فروشگاه (نسخه جاری) | `worker/src/storefront-gateway.js` | `/api`,`/sanctum` به Service Binding `API`، بقیه به `env.ASSETS` + SPA fallback + هدرهای امنیتی |
| Gateway فروشگاه (نسخه قدیمی) | `worker/src/storefront.js` | HTML را از `raw.githubusercontent.com/.../cloudflare-development/...` می‌گیرد؛ برنچ مذکور در این مخزن وجود ندارد و با Build چندفایلی فعلی سازگار نیست → کد مرده/شکسته |
| اسنپ‌شات متنی سورس | `worker/source-snapshot/worker.part-00..07` (~۹۸۲ خط) | نسخه قدیمی‌تر همان `index.js`؛ فقط آرشیو، منبع اجرا نیست |
| Migrationهای D1 | `worker/migrations/0001..0003.sql` | **ناقص**: جدول `payment_receipts` در هیچ Migration نیست (C1) |
| Seed دمو | `worker/seed/preview-demo-content.sql` | دیدگاه/بنر/صفحه دمو؛ محصولات دمو با `is_demo=1` از API عمومی حذف می‌شوند |
| فرانت‌اند | `frontend/src/**` (React 19 + Vite 7 + Tailwind 4) | داده‌ها در لحظه اجرا از API می‌آیند (`App.tsx` → `CatalogBootstrap`) |
| Build کامیت‌شده | `frontend/dist/` (۷۲ فایل) | **کهنه‌تر از سورس** (C7)؛ با `git add -f` برخلاف `.gitignore` ثبت شده |
| بک‌اند Laravel | `backend/` و `backend-source/` | دو نسخه Laravel/MySQL، غیرقابل اجرا روی Cloudflare، هیچ‌جا استفاده نمی‌شود → کد مرده |
| CI | `.github/workflows/ci.yml` | روی `cloudflare-development` تریگر می‌شود که در این مخزن وجود ندارد؛ تست‌ها را علیه URL مستقر واقعی اجرا می‌کند |

### ۲.۲ مسیر یک درخواست (آن‌گونه که کد نشان می‌دهد)

```
مرورگر → pc-faster-storefront-preview (storefront-gateway.js)
   /api/*  , /sanctum/*  → env.API.fetch(request)  → Worker API → D1
   GET/HEAD بقیه         → env.ASSETS.fetch(...)   (SPA fallback = "/")
   /healthz              → Probe داخلی /api/v1/categories
```

نکات تأییدشده در Gateway (`worker/src/storefront-gateway.js`):
- خط ۵۶–۷۴: CSP اعمال می‌شود و CSP آمده از Origin حذف می‌گردد (`script-src 'self' 'unsafe-inline'`).
- خط ۹۱–۹۴: برای مسیرهای SPA، درخواست به `/` بازنویسی می‌شود تا redirect loop رخ ندهد.
- خط ۱۰۳–۱۱۳: HTML با `no-store` سرو می‌شود؛ دارایی‌های هش‌دار کش عادی دارند.
- خط ۱۵۹–۱۶۴: هر متد غیر GET/HEAD → 405.

### ۲.۳ وضعیت اتصال واقعی فرانت‌اند ↔ بک‌اند (تأییدشده)

| قابلیت | وضعیت | شاهد |
|---|---|---|
| Hydrate کاتالوگ | واقعی | `frontend/src/App.tsx:106-167` — `GET /api/v1/categories` و `GET /api/v1/products?per_page=60` |
| تنظیمات/بنر/صفحه/ارسال | واقعی | `App.tsx:96-104,183-190` — `GET /api/v1/storefront` |
| ورود/ثبت‌نام/پروفایل/نشانی/سفارش/اعلان مشتری | واقعی | `frontend/src/lib/auth.tsx`، `pages/AccountPage.tsx:28,31-32,44-46` |
| سبد خرید | محلی (localStorage) | `frontend/src/lib/store.tsx:49,56` — `carts`/`cart_items` در D1 استفاده نمی‌شوند |
| علاقه‌مندی | محلی + همگام‌سازی برای کاربر لاگین | `store.tsx:58-65,91-99` |
| ثبت سفارش + آپلود رسید | واقعی (از نظر کد) | `pages/CartPage.tsx:41-45` → `POST /customer/orders`، `POST /customer/orders/{id}/receipt` |
| جستجو / فیلتر / مرتب‌سازی | محلی روی ۶۰ آیتم اول | `App.tsx:108`، `pages/ShopPage.tsx:29-38` |
| نظرات محصول | نمایشی (هیچ داده‌ای به آن نمی‌رسد) | `pages/ProductPage.tsx:187` |
| مشخصات فنی (specs) | نمایشی (همیشه خالی) | `App.tsx:149` — `specs: []` |
| ناوبری فوتر/هدر | استاتیک، نه از D1 | `frontend/src/data/index.ts:39` — `getNavigation: () => navigation` |
| اطلاعات تماس فروشگاه | استاتیک (Placeholder) | `data/index.ts:35` + `data/site-settings.ts` (H7) |
| فرم تماس | نمایشی (`alert`) | `pages/ContentPages.tsx:94`، `pages/EditorialPage.tsx:15` |

---

## ۳ و ۴. فهرست کامل ایرادات با شواهد (اولویت‌بندی‌شده)

سطح اطمینان هر مورد در ستون «وضعیت» آمده است: **قطعی** = از کد و/یا اجرای محلی اثبات شده؛ **ریسک** = وابسته به پیکربندی/محیط؛ **غیرقابل‌بررسی** = نیازمند محیط واقعی.

### ۳.۱ بحرانی

**C1 — جدول `payment_receipts` در هیچ Migration وجود ندارد (قطعی)**
کد در ۵ نقطه به این جدول می‌نویسد/می‌خواند: `worker/src/index.js:662, 769, 776, 1207, 1224, 1232`.
هیچ‌کدام از `worker/migrations/0001_initial.sql`، `0002_commerce_extensions.sql`، `0003_demo_data_flag.sql` آن را نمی‌سازند (بررسی برنامه‌ای: فهرست جداول ساخته‌شده در Migration در برابر جداول ارجاع‌شده در کد → تنها مورد گمشده `payment_receipts`).
`docs/DATABASE.md` هم فقط 0001 و 0002 را معرفی می‌کند و 0003 را ذکر نمی‌کند.
اثر: Schema مخزن **قابل بازتولید نیست**؛ روی یک D1 تازه، آپلود رسید (Step آخر Checkout) و مشاهده رسید مشتری/مدیر با خطای ۵۰۰ شکست می‌خورد. تنها راه فعلی، ساخت دستی جدول در محیط است که مستند نشده.

**C2 — خرید واقعی از طریق UI قابل تکمیل نیست (قطعی)**
`frontend/src/admin/AdminPage.tsx:206` فقط چهار بخش را «پشتیبانی‌شده» می‌داند:
`overview | products | categories | settings` و خط ۲۲۶ برای بقیه `UnavailableSection` رندر می‌کند.
در همان حال Checkout به سه چیز نیاز دارد که UI آن‌ها را ندارد:
- روش ارسال فعال: `index.js:708-710` هر سفارش را بدون `shipping_methods` معتبر با 422 رد می‌کند؛ UI مربوط در پنل نیست.
- اطلاعات واریز: `pages/CartPage.tsx:29,37` تا `bank_transfer.account_holder` و کارت/شبا نباشد دکمه ثبت سفارش را غیرفعال می‌کند؛ UI تنظیم آن در پنل نیست (`PUT /admin/store-settings` بدون مصرف‌کننده در UI).
- تأیید رسید: بدون `PATCH /admin/orders/{id}/receipts/{rid}` هیچ سفارشی `paid` نمی‌شود (`index.js:1224-1231`)، پس چرخه سفارش متوقف می‌ماند.
شاهد مضاعف: `frontend/src/admin/AdminExtraSection.tsx` (۶۸ خط) تمام این صفحات را پیاده‌سازی کرده اما **هیچ‌جا import نشده است** (`grep` = صفر مورد) و در Build هم وجود ندارد (جست‌وجوی `admin/reports/summary` در `frontend/dist/assets/*.js` = صفر).

**C3 — تصویر، تنوع (Variant) و گارانتی محصول قابل مدیریت نیست (قطعی)**
هیچ مسیر نویسنده‌ای برای `product_images`، `product_variants`، `product_warranties` وجود ندارد (شمارش `INSERT INTO product_*` در `worker/src/index.js` = ۰؛ این جداول فقط SELECT می‌شوند: خطوط ۳۰۱–۳۰۳، ۳۳۷–۳۳۹، ۴۰۰).
فرم محصول فقط: نام، slug، SKU، مدل، دسته، برند، قیمت، قیمت قبل، وضعیت، ویژه، demo، دو متن (`AdminPage.tsx:326-337`).
اثر: هر محصولی که از پنل ساخته شود بدون تصویر (`App.tsx:143` → `image: ""`)، بدون تنوع و بدون گارانتی منتشر می‌شود؛ کارت محصول بدون تصویر رندر می‌شود و بخش‌های تنوع/گارانتی صفحه محصول خالی می‌مانند.

**C4 — چرخه رزرو موجودی شکسته است (قطعی)**
رزرو فقط یک‌جا انجام می‌شود: `index.js:731` (`reserved_quantity = reserved_quantity + ?`).
- در تغییر وضعیت سفارش (`index.js:955-973`) هیچ تغییری در موجودی اعمال نمی‌شود؛
- در تأیید رسید (`index.js:1224-1231`) فقط وضعیت پرداخت/سفارش عوض می‌شود و `quantity` کاهش نمی‌یابد؛
- در کل کد هیچ حرکت `release` و هیچ حرکت `out` در `stock_movements` ثبت نمی‌شود (جست‌وجو = صفر).
اثر: (۱) با هر لغو/رد یا رها شدن سفارش، `reserved_quantity` برای همیشه بالا می‌ماند و کالا عملاً غیرقابل‌فروش می‌شود؛ (۲) موجودی فیزیکی هرگز کاهش نمی‌یابد؛ (۳) گزارش‌ها و `GET /admin/reports/summary` عدد نادرست می‌دهند.

**C5 — خرید محصول دارای تنوع همیشه شکست می‌خورد (قطعی)**
`inventories` قید `UNIQUE(warehouse_id,product_id,variant_key)` با `variant_key DEFAULT 0` دارد (`migrations/0001:174-177`)، و ردیف انبار به‌طور خودکار فقط بدون `variant_id` و با `variant_key=0` ساخته می‌شود (`index.js:420`).
در حالی که سفارش برای تنوع، ردیف انبار با `variant_id=?` می‌خواهد (`index.js:700`) و هیچ API‌ای برای ساخت چنین ردیفی وجود ندارد.
اثر: با انتخاب هر تنوع، پیام «موجودی کافی برای یکی از کالاها وجود ندارد» (۴۰۹) برمی‌گردد؛ تنوع‌ها عملاً غیرقابل‌فروش‌اند.

**C6 — گیت Origin سخت‌کدشده، انتقال به دامنه واقعی را مسدود می‌کند (قطعی؛ اثر محیطی = ریسک)**
`index.js:183-202` فهرست بسته‌ای دارد: `pc-faster-cloudflare.pages.dev`، دو هاست `workers.dev`، `localhost:5173`، `127.0.0.1:5173` و الگوی `*.pc-faster-cloudflare.pages.dev`.
و `index.js:1462` :
```js
if(request.headers.has("Origin") && !cors.allowed) return json({message:"Origin مجاز نیست."},403);
```
مرورگر برای درخواست‌های هم‌مبدأ **POST** هدر `Origin` می‌فرستد. بنابراین اگر فروشگاه روی دامنه‌ای غیر از فهرست بالا (مثلاً `pcfaster.ir`) سرو شود، همه نوشتن‌ها (ورود، ثبت‌نام، سفارش، تمام عملیات مدیریت) با ۴۰۳ رد می‌شوند.
همچنین `adminExtraRoutes` برای `POST /admin/bootstrap` دقیقاً Origin هاست preview را می‌خواهد (`index.js:790-793`). این یعنی راه‌اندازی مالک و کل نوشتن‌ها به یک هاست خاص قفل شده است.

**C7 — استقرار از مخزن قابل بازتولید نیست (قطعی)**
- هیچ فایل `wrangler.toml` / `wrangler.jsonc` در مخزن نیست (`find . -name "wrangler*"` = تهی). Bindingهای `DB`، `API`، `ASSETS`، مسیرها و `compatibility_date` فقط در داشبورد/مستندات توصیف شده‌اند.
- دو Gateway متناقض با نام‌های نزدیک (`storefront.js` و `storefront-gateway.js`) بدون هیچ اشاره‌ای به اینکه کدام مستقر است؛ اولی به برنچ ناموجود `cloudflare-development` و به Build تک‌فایلی ارجاع می‌دهد.
- CI روی برنچ ناموجود تنظیم شده: `ci.yml:5` (`branches: [cloudflare-development]`)، `ci.yml:138` (`git push origin HEAD:cloudflare-development`)، `assemble-worker-source.yml:15` (`ref: cloudflare-development`). برنچ‌های موجود در این مخزن: `main` و برنچ جاری.
- Build کامیت‌شده کهنه است: `frontend/dist/assets/AccountPage-BNYxp1cu.js` رشته `account/password` (فرم تغییر رمز موجود در `pages/AccountPage.tsx`) را ندارد؛ Build تازه با هش‌های متفاوت (`index-DYQq868Q.js`، `AdminPage-Bv5NGPP6.js`) تولید شد. همچنین `.gitignore` مسیر `**/dist/` را نادیده می‌گیرد اما `dist` با `git add -f` ثبت شده (`ci.yml:133`).

### ۳.۲ بالا

**H1 — ناسازگاری نقش‌های UI با مجوزهای سرور (قطعی)**
`AdminPage.tsx:23-25`:
```ts
const isAdmin = ... ["super-admin","catalog-manager","order-manager"]
const canManageCatalog = ... ["super-admin","catalog-manager"]
const canManageSettings = ... ["super-admin"]
```
`content-manager` و `inventory-manager` در سرور دارای مجوز (`content.manage`, `discounts.manage`, `reviews.manage`, `inventory.manage` — `migrations/0001:474-478`) هستند اما در UI با پیام «این حساب نقش مدیریتی ندارد» (`AdminPage.tsx:94`) کاملاً بیرون می‌مانند. UI هیچ‌گاه مجوزهای واقعی کاربر را از سرور نمی‌گیرد (`GET /auth/me` فقط `roles` می‌دهد) و منو بر اساس slug نقش تصمیم می‌گیرد، نه Permission.

**H2 — مدیرِ «مشتریان» می‌تواند حساب مدیران را غیرفعال کند (قطعی)**
`index.js:1020-1025` (`PATCH /admin/customers/{id}`، مجوز `customers.manage`) روی جدول `users` بدون هیچ شرط نقشی `is_active=0` می‌گذارد؛ تنها محافظ، غیرفعال‌نکردن حساب خودِ کاربر جاری است:
```js
if(id===gate.user.id&&body.is_active===false) return 409
```
نقش `order-manager` این مجوز را دارد → می‌تواند حساب `super-admin` را غیرفعال کند (قفل‌شدن مالک). مسیر هیچ بررسی‌ای ندارد که هدف «مشتری» باشد یا «مدیر».

**H3 — اعطای Super Admin از مسیر PUT بدون گارد POST (قطعی)**
در `POST /admin/admins` صریحاً چک می‌شود: `index.js:1114-1115` (فقط Owner می‌تواند `super-admin` بدهد).
اما در `PUT /admin/admins/{id}/roles` (`index.js:1138-1146`) این بررسی وجود ندارد و فقط نقش خودِ گوینده محافظت می‌شود. هر دارنده `admins.manage` می‌تواند نقش `super-admin` را به هر کاربری بدهد یا از سایر Super Adminها همه نقش‌ها را بگیرد. (در داده اولیه فقط `super-admin` این مجوز را دارد، پس اکنون «Defense in depth» است؛ با هر تغییر ماتریس مجوز به نقص واقعی ارتقا می‌یابد.)

**H4 — امکان چرخه در درخت دسته‌بندی (قطعی)**
`index.js:355-370`: `parent_id` از ورودی گرفته می‌شود (`data.parent_id || null`) بدون بررسی اینکه والد، خودِ گره یا از نوادگان آن نباشد. `categoryTree` (`index.js:282-295`) گره‌های درون چرخه را از ریشه‌ها حذف می‌کند → دسته و فرزندانش از API عمومی و پنل ناپدید می‌شوند (تا حد از دست رفتن دسترسی). توجه: فرم UI در `AdminPage.tsx:344` نوادگان را مسدود می‌کند، اما این فقط سمت کلاینت است.

**H5 — کاتالوگ به ۶۰ آیتم محدود و فیلتر سرور بی‌مصرف است (قطعی)**
`App.tsx:108`: `GET /api/v1/products?per_page=60` (و حداکثر مجاز سرور هم ۶۰ است: `index.js:311`).
`ShopPage.tsx:29-38` جستجو/فیلتر/مرتب‌سازی را کاملاً روی همان آرایه انجام می‌دهد. در نتیجه:
- محصول ۶۱ به بعد در هیچ صفحه‌ای (جستجو، دسته، صفحه اصلی) دیده نمی‌شود؛
- پارامترهای `q`, `category`, `brand`, `min_price`, `max_price`, `in_stock`, `on_sale`, `sort` در سرور (`index.js:309-343`) هیچ مصرف‌کننده‌ای ندارند → API مرده و بار محاسباتی منتقل‌شده به مرورگر.

**H6 — زیردسته‌ها در فروشگاه نادیده گرفته می‌شوند (قطعی)**
`App.tsx:121-129` روی آرایه ریشه‌ها `map` می‌کند و `children` را دور می‌ریزد؛ `categoryTree` خروجی تودرتو می‌دهد (`index.js:282-295`). در نتیجه دسته‌های سطح دوم نه در فهرست فروشگاه، نه در فیلتر، نه در مسیر `/category/...` ظاهر نمی‌شوند؛ محصولاتشان فقط در فهرست «همه» (و آن هم اگر در ۶۰ آیتم اول باشند) دیده می‌شوند.

**H7 — اطلاعات تماس فروشگاه هرگز از دیتابیس خوانده نمی‌شود (قطعی)**
`data/index.ts:35`:
```ts
getSiteSettings: () => ({ ...siteSettings, ...(liveStorefrontSettings.store_profile || {}) })
```
اما مصرف‌کننده‌ها `s.contact.phones/email/address/hours` را می‌خوانند: `components/layout/Footer.tsx:19,27-31`، `components/layout/Header.tsx:125-126,177`، `pages/ContentPages.tsx:94`، `pages/EditorialPage.tsx:15`.
کلیدهای `store_profile` در سرور `support_phone`, `support_email`, `address`, `hours`, `whatsapp` هستند (`index.js:1268`) و شیء `contact` را بازنویسی نمی‌کنند.
اثر: شماره‌ها/آدرس/ایمیل Placeholder (`data/site-settings.ts`: «۰۲۱-۰۰۰۰۰۰۰۰»، `info@pcfaster.ir`، «آدرس نمونه — جایگزین شود») حتی پس از تنظیم در `PUT /admin/store-settings` روی سایت باقی می‌ماند. این مستقیماً خلاف ادعای `README.md:72` است.

**H8 — حساب‌داری کوپن نادرست است (قطعی)**
`used_count` در زمان **ثبت سفارش** افزایش می‌یابد (`index.js:735`) و هیچ‌جا کاهش نمی‌یابد؛ سفارش لغوشده یا رهای مشتری، سهمیه کد را می‌سوزاند. شرط `AND (usage_limit IS NULL OR used_count<usage_limit)` در همان Statement است اما چون در `batch` اجرا می‌شود و تغییرات ۰ خط باعث خطا نمی‌شود، سقف استفاده در همزمانی قابل عبور است. محدودیت «یک استفاده به ازای هر مشتری» هم وجود ندارد.

**H9 — صفحه اصلی به محتوای استاتیک برمی‌گردد (قطعی)**
`data/index.ts:45`: اگر `homepage_sections` در D1 نباشد، `homepageSections` استاتیک برگردانده می‌شود (`data/homepage-sections.ts`، ۱۲۵ خط) که شامل هیرو با کپی بازاریابی، تایل‌های دسته، `servicesShowcase`، `moddingGallery` و بخش اعتماد با تصاویر `frontend/src/assets/**` است.
این خلاف `README.md:25` است («اگر بخش واقعی منتشر نشده باشد، وضعیت خالی خنثی و دسته‌های دیتابیس نشان داده می‌شود»).
همچنین کاروسل‌های محصول خالی می‌مانند چون داده زنده `tags` را فقط `["featured"]` یا `[]` می‌دهد (`App.tsx:148`) در حالی که Sectionها با `tag: "new"` یا `"popular"` فیلتر می‌کنند.

**H10 — زیرسیستم دیدگاه‌ها نیمه‌کاره است (قطعی)**
مدیریت دیدگاه در سرور هست (`index.js:1029-1044`) اما:
- هیچ مسیر عمومی برای خواندن دیدگاه‌های یک محصول یا ثبت دیدگاه وجود ندارد (`/api/v1/products/{slug}` در `index.js:297-307` دیدگاه برنمی‌گرداند)؛
- `ProductPage.tsx:187` از `p.reviews` می‌خواند که در Hydrate ست نمی‌شود (`App.tsx:136-165`) → همیشه «هنوز دیدگاهی ثبت نشده است»؛
- دیدگاه‌های Seed (`worker/seed/preview-demo-content.sql:13-51`) به محصولات `is_demo` وصل‌اند که عمومی نیستند → عملاً هیچ دیدگاهی روی سایت دیده نمی‌شود و پنل هم چیزی برای تأیید ندارد.

**H11 — زیرسیستم مشخصات فنی (Attributes) بلااستفاده است (قطعی)**
جداول `attributes`, `attribute_values`, `product_attribute_values` (`migrations/0001:14-33, 262-267`) هیچ مسیر API ندارند و در `App.tsx:149` مقدار `specs` همیشه `[]` است.
اثر: تب «مشخصات فنی» فقط برند/مدل/دسته را نشان می‌دهد (`ProductPage.tsx:186`) و فیلتر ویژگی‌های فنی در فروشگاه همیشه خالی است (`ShopPage.tsx:34-37` — `facetMap` خالی می‌ماند).

**H12 — مبلغ نمایش‌داده‌شده با مبلغ محاسبه‌شده سرور یکسان نیست (قطعی)**
`CartPage.tsx:50` در خلاصه سفارش `i.product.price*i.quantity` را نشان می‌دهد، در حالی که سرور `price + variant_delta + warranty_delta` را در نظر می‌گیرد (`index.js:704`) و در صورت داشتن `compare_at_price` هم تخفیف جدا محاسبه می‌شود. مشتری عددی غیر از مبلغ نهایی می‌بیند.

**H13 — هیچ مسیر بازیابی رمز عبور وجود ندارد (قطعی)**
جدول `password_reset_tokens` (`migrations/0001:243-248`) و `users.email_verified_at` بلااستفاده‌اند؛ هیچ endpoint برای فراموشی رمز/تأیید ایمیل نیست (جست‌وجوی `password_reset` در `worker/src/index.js` = صفر).
اثر عملیاتی: مشتری یا مدیری که رمز را فراموش کند، جز با دستکاری مستقیم D1 قابل بازگشت نیست.

**H14 — خروج مدیر، CSRF نشست مشتری را در همان مرورگر بی‌اعتبار می‌کند (قطعی)**
`index.js:1390-1394` (`POST /auth/logout`) کوکی `XSRF-TOKEN` را با `maxAge=0` پاک می‌کند.
اگر در همان مرورگر نشست مشتری فعال باشد، `csrf_token_hash` ذخیره‌شده در `user_sessions` مربوط به توکن قدیمی است (`index.js:529-530`) و `csrf()` (`index.js:231-251`) هرگز با توکن جدید برابر نمی‌شود → تمام نوشتن‌های مشتری (سفارش، نشانی، پروفایل) تا زمان ورود مجدد با ۴۱۹ رد می‌شود.

### ۳.۳ متوسط

| # | ایراد | شاهد |
|---|---|---|
| M1 | پارامتر عددی نامعتبر (مثل `page=abc`, `per_page=abc`) به‌جای 422 پاسخ ۲۰۰ با مقادیر `null` می‌دهد؛ در D1 واقعی احتمال خطای bind/۵۰۰ هست (اجرای محلی این را تأیید کرد: `current_page:null`, `per_page:null`) | `index.js:310-311,324-325`؛ اثبات اجرایی: فراخوانی `worker.fetch` با DB جعلی |
| M2 | هیچ پاک‌سازی/انقضای رکوردها برای `user_sessions` و `login_attempts` نیست → رشد بی‌پایان D1؛ `last_seen_at` هرگز به‌روز نمی‌شود | `index.js:504,529,257` (هیچ DELETE/UPDATE مربوطه‌ای وجود ندارد) |
| M3 | همه پاسخ‌های API `Cache-Control: no-store` دارند → کاتالوگ قابل کش لبه نیست؛ هر بازدید صفحه اصلی ≥۹ کوئری D1 (۳ درخواست: ۱+۲+۵) | `index.js:152-157,1310-1320` |
| M4 | زیرکوئری‌های همبسته per-row (تصاویر، تنوع، گارانتی، جمع موجودی) برای هر ردیف محصول → با ۶۰ ردیف تا ~۲۴۰ اسکن فرعی در یک درخواست | `index.js:335-341` |
| M5 | تصویر رسید به‌صورت base64 داخل D1 ذخیره می‌شود (~۶۸۳KB به‌ازای هر ۵۱۲KB فایل) بدون مسیر پاک‌سازی | `index.js:769`؛ `docs/DEPLOYMENT.md` (R2 فعال نیست) |
| M6 | برای محصول، فرمت slug و یکتایی SKU/slug سمت سرور اعتبارسنجی نمی‌شود → خطای UNIQUE به ۵۰۰ عمومی تبدیل می‌شود | `index.js:404-421` (فقط نام/SKU/دسته/قیمت چک می‌شود) |
| M7 | ثبت‌نام و ثبت سفارش Race-safe نیستند (check-then-insert) → در همزمانی ۵۰۰ به‌جای ۴۰۹ | `index.js:456-466` (مشتری)، `index.js:679-686` (سفارش) |
| M8 | `request_idempotency` ساخته شده اما هیچ کدی از آن استفاده نمی‌کند؛ `docs/SECURITY.md` وجود idempotency key را الزام کرده | `migrations/0002:17-25`، `docs/SECURITY.md:18` |
| M9 | عدم تعادل چند انبار: سفارش فقط **اولین** ردیف انبار را می‌بیند ولی نمایش موجودی مجموع همه انبارها است | `index.js:700-701` در برابر `index.js:300,336` |
| M10 | Migrationها idempotent نیستند (`CREATE TABLE` بدون `IF NOT EXISTS` در 0001، `ALTER TABLE` در 0003) و 0002 خودش را در `schema_migrations` ثبت نمی‌کند؛ ابزار اجرا هم مستند نیست | `0001_initial.sql` سراسر، `0003_demo_data_flag.sql:2`، `0002` (بدون INSERT در schema_migrations) |
| M11 | کوکی‌ها `SameSite=None` بدون پیشوند `__Host-`؛ چرخش (rotation) توکن نشست در ورود انجام نمی‌شود | `index.js:177`، `index.js:1360-1372` |
| M12 | متن‌های پنل به Laravel/Sanctum ارجاع می‌دهند در حالی که بک‌اند Worker است | `AdminPage.tsx:59,64,380` |
| M13 | `/api/v1/brands` و `/api/v1/settings` در قرارداد API مستند شده‌اند اما ۴۰۴ می‌دهند (اجرای محلی تأیید کرد) | `docs/API_CONTRACT.md:8-13` در برابر `index.js:1296-1334` |
| M14 | ناوبری استاتیک به دسته‌ها/مسیرهای ناموجود لینک می‌دهد (`hdd`, `fans`, `capture`, `network`, `expansion`, `laptop`, `mini-pc`, `all-in-one`, `thermal-paste`, `controller`, `webcam`, `microphone`, `/build-your-pc`, `/special-editions`) → Dead end | `frontend/src/data/navigation.ts:6-19` |
| M15 | فرم تماس در دو صفحه نمایشی است (alert) و `newsletter_subscriptions` هیچ API ندارد | `EditorialPage.tsx:15`، `ContentPages.tsx:94`، `migrations/0001:197-202` |
| M16 | ماشین حالت وضعیت سفارش وجود ندارد؛ هر جهشی مجاز است (جز خروج از cancelled/refunded) | `index.js:955-973` |

### ۳.۴ پایین

| # | ایراد | شاهد |
|---|---|---|
| L1 | `frontend/dist` (۷۲ فایل، کهنه) برخلاف `.gitignore` در Git ثبت شده → دو منبع حقیقت | `.gitignore:24` در برابر `git ls-files frontend/dist` |
| L2 | دو نسخه کد Laravel مرده (`backend/`, `backend-source/`) + وابستگی بلااستفاده `vite-plugin-singlefile` | `diff -rq backend backend-source`، `frontend/package.json` |
| L3 | `worker/source-snapshot/worker.part-00..07` نسخه قدیمی‌تر (۹۸۲ خط در برابر ۱۴۹۲) و Workflow مربوطه به برنچ ناموجود ارجاع می‌دهد | `assemble-worker-source.yml:15,22` |
| L4 | جداول بدون مصرف: `carts`, `cart_items`, `newsletter_subscriptions`, `password_reset_tokens`, `request_idempotency`, و تقریباً همه `attributes*` | `migrations/0001,0002` |
| L5 | وضعیت سفارش با نام انگلیسی خام نمایش داده می‌شود (`awaiting_payment`, `paid`, …) | `AccountPage.tsx:45,56` |
| L6 | `form-action 'self' https:` و `img-src ... https:` در CSP بسیار باز است | `storefront-gateway.js:65-72` |
| L7 | `X-XSRF-TOKEN` تنها هدر مجاز CORS است؛ افزودن هدر جدید نیازمند تغییر سرور است (شکنندگی قرارداد) | `index.js:196` |
| L8 | لینک‌های شبکه‌های اجتماعی با `href: "#"` | `data/site-settings.ts` |
| L9 | تست‌ها بدون پوشش دامنه تجاری (سفارش/انبار/کوپن/رسید/مجوز) و بدون تست فرانت‌اند | `worker/tests/*` (۲۲ تست) |

---

## ۵. قابلیت‌هایی که هنوز Mock، Static یا ناقص هستند

### ۵.۱ نمایشی / استاتیک (بدون اتصال واقعی)

| قابلیت | محل | ماهیت |
|---|---|---|
| صفحه اصلی (هیرو، تایل دسته، خدمات، گالری مادینگ، بخش اعتماد) | `data/homepage-sections.ts`, `components/sections/SectionsA|B.tsx` | محتوای استاتیک؛ فقط با ویرایش JSON در DB قابل تغییر است که UI ندارد |
| خدمات (۵ سرویس) و گالری (۶ پروژه) | `data/services.ts`, `data/gallery.ts` | استاتیک، با تصاویر `frontend/src/assets` |
| اطلاعات تماس، ساعات کاری، سوشال | `data/site-settings.ts` | Placeholder، مستقل از DB (H7) |
| ناوبری هدر/فوتر | `data/navigation.ts`, `data/footer.ts` | استاتیک؛ `navigation_items` و خروجی `navigation` در `/api/v1/storefront` استفاده نمی‌شوند |
| فرم تماس و فرم پرسش محصول | `ContentPages.tsx:94`, `EditorialPage.tsx:15`, `ProductPage.tsx:188` | `alert` / غیرفعال |
| دیدگاه کاربرها | `ProductPage.tsx:187` | هیچ داده واقعی ندارد (H10) |
| مشخصات فنی و فیلتر ویژگی | `App.tsx:149`, `ShopPage.tsx:34` | همیشه خالی (H11) |
| مرتب‌سازی «پرفروش‌ترین» و «جدیدترین» | `ShopPage.tsx:38` | به `tags` وابسته است که برای داده واقعی هرگز `bestseller`/`new` نمی‌شود → همیشه بی‌اثر |
| سبد خرید سمت سرور | `migrations/0001:74-94` | جدول هست، کد نیست (سبد در localStorage) |
| خبرنامه | `migrations/0001:197-202` | جدول هست، endpoint و UI نیست |
| بازیابی رمز | `migrations/0001:243-248` | جدول هست، جریان نیست (H13) |
| پرداخت آنلاین | `index.js:672-674` (`gateway` → 503) | صراحتاً غیرفعال؛ فقط واریز + رسید دستی |

### ۵.۲ ناقص (پیاده‌سازی هست، جریان کامل نیست)

| قابلیت | چه چیزی هست | چه چیزی کم است |
|---|---|---|
| پنل مدیریت | API برای ۱۳ ماژول | UI فقط ۴ ماژول (C2)؛ ماژول‌های آماده در `AdminExtraSection.tsx` بلااستفاده‌اند |
| محصول | CRUD + آرشیو | تصویر، تنوع، گارانتی، مشخصات (C3/H11) |
| انبار | لیست + تنظیم تعداد | رزرو/آزادسازی، تبدیل رزرو به فروش، انبار چندگانه، ایجاد ردیف برای تنوع (C4/C5/M9) |
| سفارش | ایجاد، لیست، تغییر وضعیت، رسید | ماشین حالت، آزادسازی موجودی، اطلاع‌رسانی، بازپرداخت (C4/M16) |
| کوپن | CRUD | مصرف صحیح، سقف به‌ازای کاربر، اتصال به سفارش (H8) |
| دیدگاه | مدیریت | ثبت و نمایش (H10) |
| محتوا/بنر | CRUD | UI و اتصال به صفحه اصلی (H9) |
| تنظیمات فروشگاه | `PUT /admin/store-settings` | UI و اتصال واقعی به فوتر/تماس (H7/C2) |

---

## ۶. مشکلات امنیتی و عملکردی (خلاصه تحلیلی)

### ۶.۱ نقاط قوت تأییدشده (برای جلوگیری از اصلاح نابجا)

- هش رمز PBKDF2-SHA256 با salt تصادفی و iteration ۱۵۰k/۲۱۰k؛ مقایسه در `POST /account/password` به‌صورت ثابت‌زمان (`index.js:1345-1352`). Plaintext هیچ‌جا ذخیره نمی‌شود.
- توکن نشست فقط در کوکی `HttpOnly`؛ در DB فقط SHA-256 (`index.js:171-174, 529`).
- CSRF دوگانه با تطبیق هش توکن کوکی و هش ذخیره‌شده در `user_sessions` (`index.js:231-251`)؛ ترتیب صحیح: احراز هویت → مجوز → CSRF → نوشتن (تست‌ها این را تضمین می‌کنند).
- تمام کوئری‌ها با bind parameter؛ نام جدول/ستون و `ORDER BY` تنها از فهرست‌های ثابت می‌آیند (`index.js:328-330, 1080-1095`).
- پیام خطای عمومی ۵۰۰ بدون افشای SQL/stack (`index.js:1467-1472`).
- محدودسازی نرخ ورود برای مدیر و مشتری، بر پایه هش ایمیل و IP، آستانه ۸ در ۱۵ دقیقه (`index.js:503, 1381`).
- تأیید رمزنگاری‌شده JWT در Bootstrap مالک: امضا با JWKS، `iss`، `aud`، `exp`/`nbf`/`iat` و ایمیل دقیق (`index.js:46-94`)؛ قفل یک‌باره اتمیک (`index.js:817-840`)؛ تست‌های ۲۲گانه این‌ها را پوشش می‌دهند.
- جداسازی demo: `is_demo=1` از تمام مسیرهای عمومی و از ثبت سفارش حذف است (`index.js:304, 319, 622, 627, 689`).
- اعتبارسنجی رسید: MIME مجاز، سقف حجم، بررسی Magic Bytes JPEG/PNG/WebP (`index.js:754-768`).

### ۶.۲ ریسک‌های امنیتی باقی‌مانده (ارجاع به بندهای بالا)

1. **مجوزدهی:** H2 (غیرفعال‌سازی مدیر توسط order-manager)، H3 (اعطای super-admin از PUT)، H1 (تصمیم دسترسی در UI بر پایه slug نقش).
2. **دامنه/مبدأ:** C6 (گیت Origin سخت‌کد و مسدودکننده انتقال به دامنه جدید) + حضور `localhost` در فهرست مجاز تولید (`index.js:189-190`).
3. **کوکی/نشست:** M11 (`SameSite=None` سراسری، بدون `__Host-`، بدون چرخش توکن)، H14 (بی‌اعتبار شدن CSRF مشتری پس از خروج مدیر)، M2 (نشست‌های منقضی هرگز پاک نمی‌شوند).
4. **یکپارچگی مالی:** C4 (رزرو جاودان)، H8 (کوپن)، M8 (نبود idempotency → سفارش تکراری با دوبار کلیک).
5. **حجم ورودی:** `bodyJson` فقط به `Content-Length` تکیه می‌کند (`index.js:223-229`)؛ درخواست chunked بدون این هدر می‌تواند بدنه بزرگ را تا سقف حافظه Worker بخواند. طول `q` در جستجو هم بی‌سقف است (`index.js:312, 321`).
6. **افشای اطلاعات:** `/admin/admins` همه کاربران (شامل مشتریان) را با نقش‌ها برمی‌گرداند (`index.js:1130-1133`)؛ `/admin/customers/{id}` اطلاعات هر کاربری را می‌دهد. نشت مستقیم رمز/توکن مشاهده نشد.

### ۶.۳ ریسک‌های عملکردی

1. **بار اولیه سنگین:** `three.js` (~۵۵۶KB، gzip ~۱۳۸KB) به‌صورت eager از `SectionsB.tsx:5` وارد رجیستری بخش‌ها می‌شود و در HTML با `<link rel="modulepreload" href="/assets/three-vendor-…js">` پیش‌بار می‌شود، هرچند بخش سه‌بعدی در `data/homepage-sections.ts:77` با `visible:false` خاموش است.
2. **شمار کوئری در صفحه اول:** سه درخواست (`/categories`، `/products?per_page=60`، `/storefront`) که `/storefront` خودش ۵ کوئری می‌زند (`index.js:1310-1316`).
3. **بدون کش:** `no-store` روی همه JSONها (M3) → هر بازدید مستقیم به D1.
4. **زیرکوئری همبسته per-row** (M4) و `COUNT(*)` + `LIKE '%q%'` روی جدول محصولات بدون FTS (`index.js:321, 331`).
5. **رسید در D1** (M5): خواندن تصویر از طریق Worker و `atob` برای هر بار مشاهده.
6. **زمان‌های انتظار:** فرانت برای هر endpoint عمومی مهلت ۱۵ ثانیه دارد (`App.tsx:70-90`) و خطا را با نام مسیر گزارش می‌کند؛ اما هیچ retry/backoff خودکار برای `/api/v1/products` وجود ندارد و گیت `Origin` (C6) می‌تواند همه نوشتن‌ها را در دامنه جدید به ۴۰۳ تبدیل کند بدون مسیر بازیابی.

---

## ۷. مواردی که برای تأیید نیاز به محیط واقعی دارند (غیرقابل‌بررسی در این سند)

| # | مورد | چرا اینجا قابل تأیید نیست | روش تأیید پیشنهادی |
|---|---|---|---|
| V1 | موجود بودن واقعی جدول `payment_receipts` در D1 فعلی | دسترسی به D1 نبود | `wrangler d1 execute <db> --command "SELECT sql FROM sqlite_master WHERE name='payment_receipts'"` |
| V2 | نسخه مستقر Worker با این مخزن یکسان است یا نه (v32/v26 ادعاشده در `docs/DEPLOYMENT.md`) | دسترسی به حساب Cloudflare نبود | مقایسه hash اسکریپت مستقر با `worker/src/index.js`؛ `wrangler versions list` |
| V3 | پیکربندی Cloudflare Access روی `/admin/setup` و `/api/v1/admin/bootstrap` و رفتار ۳۰۲ به `cloudflareaccess.com` | CI این را در محیط بیرونی ادعا می‌کند (`ci.yml:45-72`) | اجرای همان دستورهای curl از بیرون |
| V4 | Bindingهای `DB`/`API`/`ASSETS`، `compatibility_date`، مسیرها و دامنه سفارشی | هیچ wrangler config در مخزن نیست | استخراج از داشبورد و ثبت در مخزن |
| V5 | رفتار کوکی‌ها با `SameSite=None` در مرورگرهای دارای مسدودسازی Third-party | نیاز به مرورگر واقعی + دامنه مستقر | تست دستی ورود/سفارش در Safari و Chrome سخت‌گیر |
| V6 | خطای واقعی D1 برای `page=abc` / NaN در bind | D1 واقعی لازم است (اینجا فقط DB جعلی) | اجرای درخواست روی Preview و مشاهده لاگ Worker |
| V7 | رفتار واقعی همزمانی رزرو موجودی (`CHECK(reserved_quantity<=quantity)`) و سفارش‌های همزمان | نیاز به D1 واقعی | تست بار با دو درخواست موازی |
| V8 | اندازه واقعی D1 و اثر ذخیره رسیدها | نیاز به D1 | `wrangler d1 info` |
| V9 | اینکه داده‌های دمو (`is_demo=1`) در حال حاضر چند رکورد و چند تصویر است (مستندات می‌گوید ۴۳+۴۳) | نیاز به D1 | `SELECT COUNT(*) FROM products WHERE is_demo=1` |
| V10 | زمان رندر واقعی و Core Web Vitals با سه‌بعدی پیش‌بارگذاری‌شده | نیاز به مرورگر/شبکه واقعی | Lighthouse روی Preview |

---

## ۸. نقشه راه اصلاحات مرحله‌بندی‌شده

> ترتیب پیشنهادی بر پایه «ریسک از دست رفتن داده/پول» و «سدهای رسیدن به فروش واقعی» است. هیچ مرحله‌ای شامل بازطراحی ظاهری نیست.

### مرحله ۰ — تثبیت وضعیت (بدون تغییر رفتار)
1. ثبت `wrangler.jsonc` برای هر دو Worker (بایندینگ‌ها، `compatibility_date`، مسیرها، `assets`) و افزودن اسکریپت‌های `d1 migrations apply` (C7، V4).
2. حذف/آرشیو قطعی یکی از دو Gateway؛ برچسب‌گذاری `storefront.js` و `source-snapshot` به‌عنوان «فقط آرشیو» یا حذف آن‌ها (C7، L3).
3. بازتولید `frontend/dist` از سورس فعلی و تصمیم صریح درباره ثبت یا عدم ثبت آن در Git (L1).
4. اصلاح `ci.yml` برای تریگر روی برنچ واقعی و حذف وابستگی به URL بیرونی در jobs پایه (C7).
5. به‌روزرسانی مستندات متناقض (`README.md:72`, `docs/ARCHITECTURE.md`, `docs/TESTING.md:38`, `docs/DATABASE.md`) و ثبت ممنوعیت ارجاع به Laravel در UI (M12، بند ۱۰).

### مرحله ۱ — بستن شکاف‌های داده و مجوز (اولویت امنیت/یکپارچگی)
1. افزودن `0004_payment_receipts.sql` با همان شکل مصرف‌شده در کد و ستون‌های `reviewed_by`, `review_note`, `reviewed_at`, `status` (C1).
2. اصلاح `PATCH /admin/customers/{id}`: محدودکردن به کاربران بدون نقش + منع هدف قرار دادن مدیران (H2).
3. افزودن گارد `super-admin` به `PUT /admin/admins/{id}/roles` هم‌ارز با `POST` (H3).
4. بررسی چرخه در `POST/PUT /admin/categories` (H4).
5. جایگزینی/توسعه گیت Origin با فهرست قابل‌پیکربندی (متغیر محیطی/`env`) و حذف `localhost` از پیکربندی تولید (C6).

### مرحله ۲ — فعال‌سازی جریان فروش واقعی
1. آزادسازی/تبدیل رزرو: حرکت `release` در لغو/رد و حرکت `out` + کاهش `quantity` در تأیید پرداخت/تحویل، همه در یک `batch` (C4).
2. پشتیبانی انبار تنوع: `variant_key` را برابر `variant_id` (یا ۰ برای بدون تنوع) ست‌کردن و مسیر مدیریت موجودی تنوع (C5)، به‌همراه جمع موجودی چند انبار (M9).
3. افزودن مسیرهای مدیریت `product_images`، `product_variants`، `product_warranties` و اتصال آن‌ها به فرم محصول در پنل (C3).
4. سیم‌کشی `AdminExtraSection.tsx` به `AdminPage` برای: سفارش‌ها/رسیدها، روش‌های ارسال، اطلاعات فروشگاه و بانک (C2). این کار ظاهر پنل را تغییر نمی‌دهد چون مؤلفه موجود با همان طراحی نوشته شده است.
5. اصلاح مبلغ خلاصه سفارش در فرانت (H12).
6. اصلاح حساب‌داری کوپن + محدودیت هر مشتری (H8).

### مرحله ۳ — کاتالوگ و جستجوی درست
1. صفحه‌بندی واقعی کاتالوگ یا حذف سقف ۶۰ با استفاده از پارامترهای موجود API (H5).
2. فشرده‌سازی درخت دسته‌ها در فرانت‌اند تا زیردسته‌ها هم بیایند و مسیر `/category/<slug>` کار کند (H6).
3. اتصال `store_profile` به `contact` (H7) و اتصال `navigation_items` به هدر/فوتر (M14).
4. تصمیم صریح درباره صفحه اصلی: یا نمایش وضعیت خالی خنثی، یا انتشار بخش‌های واقعی و حذف fallback استاتیک (H9).

### مرحله ۴ — امنیت تکمیلی و کارایی
1. Idempotency واقعی برای `POST /customer/orders` با جدول موجود (M8).
2. پاک‌سازی دوره‌ای `user_sessions`/`login_attempts` و به‌روزرسانی `last_seen_at` (M2).
3. حل H14 (پاک نکردن `XSRF-TOKEN` در خروج مدیر یا چرخش هم‌زمان توکن مشتری).
4. Lazy-load کردن `HardwareScene` (بخش ۶.۳ بند ۱).
5. کش لبه برای کاتالوگ عمومی با `ETag`/`s-maxage` محافظه‌کارانه و `Cache-Control` تفکیک‌شده (M3).
6. اعتبارسنجی اعداد ورودی و پاسخ ۴۲۲ به‌جای `null` (M1).
7. مسیر بازیابی رمز مبتنی بر ایمیل تأییدشده (H13) و حذف هدرهای بیش‌ازحد باز CSP (L6).

---

## ۹. تست‌های لازم برای تأیید هر اصلاح

> تست‌های موجود در `worker/tests/*` با DB جعلی کار می‌کنند و باید **دست‌نخورده** بمانند (۲۲/۲۲ پاس). موارد زیر باید افزوده شوند.

| اصلاح | تست پیشنهادی |
|---|---|
| C1 | تست مهاجرت: ساخت D1 خالی → اجرای 0001..0004 → `SELECT` روی `payment_receipts` و یک آپلود رسید واقعی |
| C2 | تست E2E مرورگر: ورود مدیر → ساخت محصول → افزودن تصویر → تعریف روش ارسال → ثبت اطلاعات بانکی → سفارش مشتری → آپلود رسید → تأیید مدیر → وضعیت `paid` |
| C3 | تست API: POST/PUT تصویر/تنوع/گارانتی + بررسی ذخیره در جداول و بازتاب در `GET /api/v1/products/{slug}` |
| C4 | تست موجودی: سفارش → لغو → بررسی بازگشت `reserved_quantity`؛ سفارش → تأیید رسید → بررسی کاهش `quantity` و ثبت `stock_movements('out')` |
| C5 | تست سفارش با `variant_id` معتبر و موجودی تنوع؛ انتظار ۲۰۱ (امروز ۴۰۹ می‌دهد) |
| C6 | تست Origin: `Origin: https://pcfaster.ir` روی `POST /auth/login`؛ انتظار مجاز پس از پیکربندی و ۴۰۳ برای مبدأ ناشناس |
| C7 | تست «مخزن منبع حقیقت»: در CI اثبات شود `frontend/dist` از Build همین کامیت تولید شده و اسکریپت مستقر با فایل مخزن یکسان است |
| H1 | تست ماتریس نقش: برای هر ۵ نقش، فهرست بخش‌های مجاز UI برابر با Permissionهای سرور |
| H2 | تست: `order-manager` روی `PATCH /admin/customers/{superAdminId}` → انتظار ۴۰۳/۴۰۹ |
| H3 | تست: مدیر دارای `admins.manage` ولی بدون `super-admin` → `PUT` با `roles:["super-admin"]` → انتظار ۴۰۳ |
| H4 | تست: ساخت A → B → سپس `PUT A` با `parent_id=B` → انتظار ۴۲۲ |
| H5 | تست با ۱۰۰ محصول فعال: وجود محصول ۶۱ تا ۱۰۰ در جستجو/دسته/صفحه‌بندی |
| H6 | تست: ساخت زیردسته + محصول در آن → نمایش در `/shop` و `/category/<slug>` |
| H7 | تست: `PUT /admin/store-settings` → بازخوانی صفحه `/contact` و فوتر و مشاهده همان مقادیر |
| H8 | تست: سفارش با کوپن یک‌بارمصرف → لغو → بررسی `used_count`؛ دو سفارش هم‌زمان با `usage_limit=1` → یکی ۴۲۲ |
| H10/H11 | تست: ثبت دیدگاه واقعی و بازتابش در `GET /api/v1/products/{slug}`؛ ذخیره مشخصات فنی و نمایش در تب مشخصات |
| H14 | تست: ورود مدیر + ورود مشتری در یک مرورگر → خروج مدیر → ثبت سفارش مشتری → انتظار موفقیت |
| M1 | تست: `?page=abc`, `?per_page=abc`, `?min_price=abc` → انتظار ۴۲۲ و عدم خطای ۵۰۰ |
| M8 | تست: دو `POST /customer/orders` با یک idempotency key → فقط یک سفارش |
| M9 | تست: موجودی split بین دو انبار → سفارش مقدار موجود باید موفق شود |
| M13 | تست قرارداد: تطبیق فهرست مسیرهای `docs/API_CONTRACT.md` با مسیرهای واقعی Worker |
| سه‌بعدی/CW | Lighthouse روی Preview با بودجه LCP/INP و بررسی نبود chunk سه‌بعدی در بار اول |

---

## ۱۰. مواردی که نباید تغییر کنند

1. **طراحی و هویت بصری:** پالت زغالی/بنفش، RTL، فونت Vazirmatn، ساختار Header/Footer/Panels و «بوم روشن» فقط در صفحات فروشگاه/حساب — طبق `frontend/PROJECT_STATE.md:1,225` و `docs/FRONTEND_PRESERVATION.md`. هیچ اصلاحی نباید ظاهر فعلی را بازطراحی کند.
2. **وفاداری پنل مدیریت:** `frontend/src/admin/AdminPage.tsx` و `admin.css` باید از نظر چیدمان، منو، جدول، مودال و رفتار واکنش‌گرا حفظ شوند (هش‌های مرجع در `docs/ADMIN_PANEL.md`). افزودن بخش‌های جدید باید با همان الگوها و ترجیحاً با وصل‌کردن `AdminExtraSection.tsx` انجام شود، نه بازنویسی.
3. **قرارداد Frontend↔Backend:** مسیرهای `/api/v1/*`، `/sanctum/csrf-cookie`، نام کوکی‌ها `pcf_session` و `pcf_customer_session`، هدر `X-XSRF-TOKEN`، و شکل پاسخ‌های صفحه‌بندی‌شده (`data/current_page/last_page/per_page/total/from/to`).
4. **مدل امنیتی:** PBKDF2 + salt، کوکی HttpOnly برای نشست، CSRF دوگانه با تطبیق هش در `user_sessions`، ترتیب «احراز هویت → مجوز → CSRF → نوشتن»، و پیام خطای عمومی ۵۰۰.
5. **سیاست Demo:** محصولات `is_demo=1` هرگز عمومی نشوند و برای «پرکردن ظاهر فروشگاه» واقعی اعلام نشوند (`README.md:27`).
6. **Bootstrap یک‌باره مالک:** قفل اتمیک `admin_bootstrap_used`، تأیید JWT با `aud`/`iss`/`email`، و ممنوعیت بازگشت به روش «توکن دستی» (`docs/DEPLOYMENT.md:60`).
7. **مرز محیط‌ها:** Preview و Production جدا؛ هیچ تغییری روی Production/D1 آن بدون مجوز صریح؛ هیچ Secret در مخزن.
8. **تست‌های موجود:** ۲۲ تست فعلی Worker (CSRF، رمز، JWT، Bootstrap، پرچم demo) باید سبز بمانند و نباید برای «آسان‌سازی» تضعیف شوند.
9. **روتر هش و مسیر `/admin`:** رفتار فعلی (`frontend/src/lib/router.tsx:9-20`) و پشتیبانی SPA fallback در Gateway.
10. **D1 به‌عنوان منبع حقیقت تجاری:** قیمت، موجودی، مبلغ ارسال و تخفیف باید سمت سرور محاسبه شوند (بدون اعتماد به مقادیر کلاینت).

---

## پیوست: آنچه در این بررسی اجرا شد (قابل تکرار)

```bash
# ۱) تست‌های Worker
node --test worker/tests/*.test.mjs
#   → tests 22, pass 22, fail 0

# ۲) TypeScript و Build فرانت‌اند
cd frontend && npm ci --no-audit --no-fund && npm run typecheck && npm run build
#   → typecheck: بدون خطا ؛ build: موفق (~۵٫۷ ثانیه)
#   → خروجی Build با فایل‌های کامیت‌شده در dist تفاوت هش داشت (شاهد کهنگی dist)
#   → dist سپس با git checkout/git clean بازگردانده شد

# ۳) بررسی پوشش جداول
for t in $(grep -o "\(INSERT INTO\|FROM\|JOIN\|UPDATE\) [a-z_]*" worker/src/index.js | awk '{print $3}' | sort -u); do
  grep -qx "$t" <(grep -h "CREATE TABLE" worker/migrations/*.sql | sed 's/CREATE TABLE \(IF NOT EXISTS \)\?//' | cut -d'(' -f1 | tr -d ' ') || echo "NOT CREATED: $t"
done
#   → NOT CREATED: payment_receipts

# ۴) تست رفتار مسیرهای عمومی با DB جعلی (import مستقیم worker/src/index.js)
#   /api/v1/products?page=abc      → 200 { current_page: null }
#   /api/v1/products?per_page=abc  → 200 { per_page: null, last_page: null }
#   /api/v1/brands                 → 404
#   /api/v1/settings               → 404
```

**پایان گزارش.** هیچ ادعایی در این سند به نسخه‌های مستقر، محتوای D1 یا تنظیمات داشبورد Cloudflare نسبت داده نشده است مگر آنکه صریحاً «غیرقابل‌بررسی» علامت خورده باشد.
