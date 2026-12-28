-- Preview-only demo content seed.
-- Apply ONLY to pc-faster-store-preview-db. Never run this file against production.
-- Demo accounts are inactive, have no roles, and use an invalid non-PBKDF2 password marker.
-- All review titles and copy explicitly label their content as sample data.

INSERT OR IGNORE INTO users(name,email,password_hash,is_active) VALUES
 ('کاربر آزمایشی ۱','preview.reviewer01@example.invalid','DISABLED-DEMO-ACCOUNT-NO-LOGIN',0),
 ('کاربر آزمایشی ۲','preview.reviewer02@example.invalid','DISABLED-DEMO-ACCOUNT-NO-LOGIN',0),
 ('کاربر آزمایشی ۳','preview.reviewer03@example.invalid','DISABLED-DEMO-ACCOUNT-NO-LOGIN',0),
 ('کاربر آزمایشی ۴','preview.reviewer04@example.invalid','DISABLED-DEMO-ACCOUNT-NO-LOGIN',0),
 ('کاربر آزمایشی ۵','preview.reviewer05@example.invalid','DISABLED-DEMO-ACCOUNT-NO-LOGIN',0);

INSERT INTO reviews(product_id,user_id,rating,title,body,status)
SELECT p.id,u.id,5,'نظر آزمایشی – قدرت پردازش','این یک دیدگاه آزمایشی برای بررسی نمایش نظرها، امتیاز و پنل مدیریت است. اطلاعات واقعی مشتری نیست.','approved'
FROM products p JOIN users u ON u.email='preview.reviewer01@example.invalid' WHERE p.slug='gpu-rtx-b';

INSERT INTO reviews(product_id,user_id,rating,title,body,status)
SELECT p.id,u.id,4,'نظر آزمایشی – ارزش خرید','داده نمونه محیط Preview؛ برای آزمایش مرتب‌سازی دیدگاه‌ها و وضعیت تأیید ثبت شده است.','approved'
FROM products p JOIN users u ON u.email='preview.reviewer02@example.invalid' WHERE p.slug='gpu-rtx-a';

INSERT INTO reviews(product_id,user_id,rating,title,body,status)
SELECT p.id,u.id,5,'نظر آزمایشی – عملکرد','نمونه‌ای برای بررسی تجربه ثبت و مدیریت دیدگاه پردازنده در فروشگاه.','approved'
FROM products p JOIN users u ON u.email='preview.reviewer03@example.invalid' WHERE p.slug='cpu-i7';

INSERT INTO reviews(product_id,user_id,rating,title,body,status)
SELECT p.id,u.id,4,'نظر آزمایشی – امکانات','این متن ساختگی و مخصوص تست بخش نظرات است؛ به مشتری واقعی تعلق ندارد.','approved'
FROM products p JOIN users u ON u.email='preview.reviewer04@example.invalid' WHERE p.slug='mb-z790';

INSERT INTO reviews(product_id,user_id,rating,title,body,status)
SELECT p.id,u.id,5,'نظر آزمایشی – سازگاری','داده نمونه برای بررسی نمایش امتیاز و ارتباط دیدگاه با محصول.','approved'
FROM products p JOIN users u ON u.email='preview.reviewer05@example.invalid' WHERE p.slug='ram-xpg';

INSERT INTO reviews(product_id,user_id,rating,title,body,status)
SELECT p.id,u.id,4,'نظر آزمایشی – سرعت','نمونه دیدگاه جهت تست فهرست، فیلتر وضعیت و تأیید ادمین.','approved'
FROM products p JOIN users u ON u.email='preview.reviewer01@example.invalid' WHERE p.slug='ssd-fc';

INSERT INTO reviews(product_id,user_id,rating,title,body,status)
SELECT p.id,u.id,5,'نظر آزمایشی – خنک‌کنندگی','متن آزمایشی محیط Preview است و نباید به‌عنوان تجربه خریدار تلقی شود.','approved'
FROM products p JOIN users u ON u.email='preview.reviewer02@example.invalid' WHERE p.slug='cool-aio';

INSERT INTO reviews(product_id,user_id,rating,title,body,status)
SELECT p.id,u.id,4,'نظر آزمایشی – کیفیت تصویر','این دیدگاه برای تست داده‌های مرتبط با مانیتور در محیط آزمایشی است.','approved'
FROM products p JOIN users u ON u.email='preview.reviewer03@example.invalid' WHERE p.slug='mon-34';

INSERT INTO reviews(product_id,user_id,rating,title,body,status)
SELECT p.id,u.id,5,'نظر آزمایشی – ارگونومی','دیدگاه نمایشی برای تست امتیازدهی و مدیریت نظرات.','approved'
FROM products p JOIN users u ON u.email='preview.reviewer04@example.invalid' WHERE p.slug='mouse-rgb';

INSERT INTO reviews(product_id,user_id,rating,title,body,status)
SELECT p.id,u.id,4,'نظر آزمایشی – تجربه تایپ','این نظر کاملاً نمونه است و صرفاً برای بررسی عملکرد فروشگاه درج شده است.','approved'
FROM products p JOIN users u ON u.email='preview.reviewer05@example.invalid' WHERE p.slug='kb-rgb';

INSERT INTO banners(slot,title,description,image_path,href,action_label,is_active,sort_order) VALUES
 ('home','[پیش‌نمایش] پیشنهاد ویژه قطعات گیمینگ','بنر نمایشی برای بررسی مدیریت محتوای صفحه اصلی.',NULL,'/shop','مشاهده محصولات',1,1),
 ('home','[پیش‌نمایش] سیستم‌های اسمبل‌شده PC FASTER','محتوای آزمایشی فروشگاه؛ تصویر و لینک در پنل قابل تنظیم هستند.',NULL,'/gaming-pcs','مشاهده سیستم‌ها',1,2),
 ('announcement','[پیش‌نمایش] فروشگاه در حالت آزمایشی','اطلاعات و قیمت‌ها نمونه هستند و پرداخت واقعی غیرفعال است.',NULL,'/shop','مشاهده کاتالوگ',1,1);

INSERT INTO content_pages(title,slug,body,status,meta_title,meta_description,published_at) VALUES
 ('درباره PC FASTER','about-pc-faster','این صفحه نمونه برای محیط Preview ساخته شده است. PC FASTER فروشگاه تخصصی قطعات کامپیوتر، سیستم‌های گیمینگ و ورک‌استیشن است. این محتوا موقت است و پیش از انتشار رسمی باید بازبینی شود.','published','درباره PC FASTER | نسخه آزمایشی','صفحه معرفی نمونه در محیط Preview.',strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 ('راهنمای ارسال سفارش','shipping-guide','محتوای آزمایشی: روش‌های ارسال، محدوده پوشش، هزینه و زمان تحویل در نسخه رسمی باید با اطلاعات واقعی فروشگاه تکمیل شود.','published','راهنمای ارسال | نسخه آزمایشی','اطلاعات ارسال نمونه و غیرقطعی.',strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 ('ضمانت و خدمات پس از فروش','warranty-guide','محتوای نمونه محیط Preview: شرایط گارانتی و خدمات هر قطعه باید مطابق ضمانت‌نامه تأمین‌کننده و قوانین فروشگاه اعلام شود.','published','ضمانت و خدمات | نسخه آزمایشی','اطلاعات ضمانت نمایشی برای تست پنل محتوا.',strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 ('راهنمای انتخاب کارت گرافیک','gpu-buying-guide','مقاله نمونه جهت بررسی صفحات محتوایی: هنگام انتخاب کارت گرافیک، رزولوشن نمایشگر، نوع بازی و نرم‌افزار، ظرفیت حافظه و توان پاور را در نظر بگیرید. این متن محتوای نهایی نیست.','published','راهنمای کارت گرافیک | نمونه','مقاله آزمایشی محیط Preview.',strftime('%Y-%m-%dT%H:%M:%fZ','now'));
