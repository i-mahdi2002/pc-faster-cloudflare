# راهبرد تست

## API
- Health و اتصال D1
- CORS برای Production، Preview و localhost
- CSRF token issue/verification
- نشست مدیر/مشتری و ابطال نشست
- RBAC برای هر ماژول
- Query validation، pagination، sorting و search
- مالکیت customer addresses/orders/notifications
- checkout: قیمت، موجودی، coupon، shipping، idempotency
- order/payment states و audit log

## Frontend
- Build و TypeScript strict.
- تست‌های routeهای Hash Router.
- رگرسیون بصری Header, Home, Shop, Product, Cart, Checkout, Account, Admin.
- RTL و responsive در موبایل و دسکتاپ.
- دسترس‌پذیری focus/keyboard در فیلترها و مودال‌ها.

## گزارش نتیجه
هر تست در CI باید commit SHA، command و نتیجه واقعی داشته باشد. تست اجرا نشده نباید passed علامت بخورد.
