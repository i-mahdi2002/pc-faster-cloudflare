import { useEffect, useMemo, useState } from "react";
import { Minus, Plus, Trash2, ShoppingBag, ArrowLeft, ShieldCheck, LoaderCircle } from "lucide-react";
import { dataProvider, isCatalogApiConnected } from "@/data";
import { useAuth } from "@/lib/auth";
import { apiRequest } from "@/lib/api/client";
import type { Product } from "@/data/types";
import { useStore } from "@/lib/store";
import { Link } from "@/lib/router";
import { Container, Img } from "@/components/ui/primitives";
import { faNum } from "@/lib/format";

export function CartPage() {
  const { cart, setQty, removeFromCart } = useStore();
  const items = useMemo(() => Object.entries(cart).map(([lineId, qty]) => {
    const [id, variantId, warrantyId] = lineId.split("::");
    const product = dataProvider.getProduct(id);
    const variant = product?.variants?.find((v) => v.id === variantId);
    const warranty = product?.warranties?.find((w) => w.id === warrantyId);
    const unitPrice = product ? Math.round((product.price + (variant?.priceDelta ?? 0) + (warranty?.priceDelta ?? 0)) * (1 - (product.discountPercent ?? 0) / 100)) : 0;
    return { lineId, product, qty, variant, warranty, unitPrice };
  }).filter((x): x is {lineId:string;product:Product;qty:number;variant:NonNullable<Product["variants"]>[number]|undefined;warranty:NonNullable<Product["warranties"]>[number]|undefined;unitPrice:number} => !!x.product), [cart]);
  const subtotal = items.reduce((sum, x) => sum + x.unitPrice * x.qty, 0);
  const hasDemoItems = items.some(item => item.product.contentMode === "demo");
  const canCheckout = isCatalogApiConnected() && items.length > 0 && !hasDemoItems && items.every(item => item.product.availability === "in-stock");
  return <div className="cart-page min-h-[65vh] bg-paper text-ink">
    <div className="border-b border-paperline bg-white"><Container className="py-7"><p className="text-xs text-ink2">خانه / سبد خرید</p><h1 className="mt-2 text-2xl font-black">سبد خرید شما</h1><p className="mt-1 text-sm text-ink2">{faNum(items.length)} محصول در سبد خرید</p></Container></div>
    <Container className="grid gap-6 py-7 lg:grid-cols-[1fr_360px]"><div className="col-span-full rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-7 text-amber-900">{!isCatalogApiConnected() ? "کاتالوگ از API دریافت نشده است؛ اطلاعات محلی فقط برای پیش‌نمایش هستند." : hasDemoItems ? "این محیط Preview است و اقلام سبد داده آزمایشی‌اند؛ ثبت سفارش واقعی در محیط آزمایشی مسدود است." : "قیمت و موجودی نهایی در زمان ثبت سفارش دوباره در سرور بررسی می‌شوند. سبد خرید فعلی در همین مرورگر نگهداری می‌شود."}</div>
      {items.length === 0 ? <div className="col-span-full rounded-3xl border border-paperline bg-white px-5 py-16 text-center"><ShoppingBag className="mx-auto mb-4 text-accent" size={44}/><h2 className="text-xl font-black">سبد خرید شما خالی است</h2><p className="mt-2 text-sm text-ink2">برای شروع، محصولات موردنیازتان را از فروشگاه انتخاب کنید.</p><Link to="/products" className="mt-6 inline-flex items-center gap-2 rounded-xl commerce-cta px-6 py-3 font-bold text-white">مشاهده محصولات <ArrowLeft size={17}/></Link></div> : <>
        <section className="space-y-3">
          {items.map(({lineId,product:p,qty,variant,warranty,unitPrice}) => <article key={lineId} className="grid grid-cols-[84px_1fr] gap-3 rounded-2xl border border-paperline bg-white p-3 sm:grid-cols-[112px_1fr_auto] sm:items-center sm:p-4">
            <Link to={`/product/${p.slug}`} className="aspect-square overflow-hidden rounded-xl bg-paper"><Img src={p.image} alt={p.name}/></Link>
            <div className="min-w-0"><Link to={`/product/${p.slug}`} className="line-clamp-2 text-sm font-extrabold hover:text-accent">{p.name}</Link><p className="mt-1 text-xs text-ink2" dir="ltr">{p.brand} · {p.model}</p>{(variant || warranty) && <p className="mt-1 text-[11px] text-ink2">{variant?.label ?? "مدل پایه"}{warranty ? ` · ${warranty.label}` : ""}</p>}<p className="mt-2 text-sm font-black">{faNum(unitPrice)} تومان <span className="font-normal text-ink2">/ هر عدد</span></p><p className="mt-1 text-xs text-amber-700">موجودی نمونه؛ تأیید نشده</p>
              <div className="mt-3 flex items-center gap-3"><div className="flex items-center rounded-lg border border-paperline"><button aria-label="کاهش تعداد" onClick={()=>setQty(lineId,qty-1)} className="p-2"><Minus size={14}/></button><span className="min-w-8 text-center text-sm font-bold">{faNum(qty)}</span><button aria-label="افزایش تعداد" onClick={()=>setQty(lineId,qty+1)} className="p-2"><Plus size={14}/></button></div><button onClick={()=>removeFromCart(lineId)} className="flex items-center gap-1 text-xs text-rose-600"><Trash2 size={14}/> حذف</button></div>
            </div>
            <div className="col-span-2 text-left text-sm font-black sm:col-span-1 sm:min-w-28">{faNum(unitPrice*qty)} تومان</div>
          </article>)}
          <Link to="/products" className="inline-flex items-center gap-2 py-2 text-sm font-bold text-accent">← ادامه خرید</Link>
        </section>
        <aside className="h-fit rounded-2xl border border-paperline bg-white p-5 lg:sticky lg:top-28">
          <h2 className="text-lg font-black">خلاصه سفارش</h2>
          <div className="my-4 border-t border-dashed border-paperline pt-4"><div className="flex items-center justify-between"><span className="font-bold">جمع نمونه کالاها</span><strong className="text-xl">{faNum(subtotal)} <small className="text-xs">تومان</small></strong></div></div>
          {canCheckout ? <Link to="/checkout" className="flex h-12 w-full items-center justify-center rounded-xl commerce-cta font-extrabold text-white">ادامه و تکمیل سفارش</Link> : <button type="button" disabled className="flex h-12 w-full cursor-not-allowed items-center justify-center rounded-xl bg-slate-300 font-extrabold text-slate-600">ثبت سفارش در این محیط در دسترس نیست</button>}
          <p className="mt-3 text-xs leading-6 text-ink2">{hasDemoItems ? "محصولات نمایشی Preview قابل خرید نیستند." : !isCatalogApiConnected() ? "ابتدا باید کاتالوگ معتبر از API دریافت شود." : "فقط محصولات دارای موجودی و قیمت تأییدشده امکان ثبت سفارش دارند."}</p>
        </aside>
      </>}
    </Container>
  </div>;
}


export function CheckoutPage() {
  const { cart, removeFromCart } = useStore();
  const { user, addresses, loading: authLoading } = useAuth();
  const [addressId, setAddressId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [order, setOrder] = useState<{ order_number: string; total_toman: number } | null>(null);

  const items = useMemo(() => Object.entries(cart).map(([lineId, qty]) => {
    const [id, variantId, warrantyId] = lineId.split("::");
    const product = dataProvider.getProduct(id);
    const variant = product?.variants?.find(v => v.id === variantId);
    const warranty = product?.warranties?.find(w => w.id === warrantyId);
    const unitPrice = product
      ? Math.round((product.price + (variant?.priceDelta ?? 0) + (warranty?.priceDelta ?? 0)) * (1 - (product.discountPercent ?? 0) / 100))
      : 0;
    return { lineId, product, quantity: qty, variant, warranty, unitPrice };
  }).filter((item): item is { lineId: string; product: Product; quantity: number; variant: NonNullable<Product["variants"]>[number] | undefined; warranty: NonNullable<Product["warranties"]>[number] | undefined; unitPrice: number } => !!item.product), [cart]);

  useEffect(() => {
    if (!addressId && addresses.length) {
      setAddressId(addresses.find(address => address.isDefault)?.id || addresses[0].id);
    }
  }, [addresses, addressId]);

  const demoItems = items.some(item => item.product.contentMode === "demo");
  const eligible = isCatalogApiConnected() && items.length > 0 && !demoItems && items.every(item => item.product.availability === "in-stock");

  const submitOrder = async () => {
    if (!eligible || !user || !addressId || busy) return;
    setBusy(true); setError("");
    try {
      const result = await apiRequest<{ order: { id: number; order_number: string; status: string; total_toman: number }; payment: { status: string; gateway: string; message: string } }>("/customer/orders", {
        method: "POST",
        body: JSON.stringify({
          address_id: Number(addressId),
          shipping_method: "manual",
          items: items.map(item => ({
            product_slug: item.product.slug,
            quantity: item.quantity,
            variant_id: item.variant && /^\d+$/.test(item.variant.id) ? Number(item.variant.id) : null,
            warranty_code: item.warranty?.id || null,
          })),
        }),
      });
      setOrder({ order_number: result.order.order_number, total_toman: result.order.total_toman });
      for (const item of items) removeFromCart(item.lineId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ثبت درخواست سفارش انجام نشد.");
    } finally { setBusy(false); }
  };

  return <div className="cart-page min-h-[65vh] bg-paper text-ink">
    <Container className="py-10">
      <div className="mx-auto max-w-3xl">
        {order ? <div className="rounded-3xl border border-emerald-200 bg-white p-8 text-center">
          <ShieldCheck size={46} className="mx-auto text-emerald-600"/>
          <h1 className="mt-4 text-2xl font-black">درخواست سفارش ثبت شد</h1>
          <p className="mt-3 text-sm leading-7 text-ink2">شماره پیگیری: <b dir="ltr">{order.order_number}</b></p>
          <p className="mt-2 text-sm leading-7 text-ink2">مبلغ موقت کالاها: <b>{faNum(order.total_toman)} تومان</b></p>
          <div className="mt-5 rounded-xl bg-amber-50 p-4 text-sm leading-7 text-amber-900">درگاه پرداخت هنوز پیکربندی نشده است و هیچ مبلغی دریافت نشده. هزینه ارسال و پرداخت نهایی باید پس از راه‌اندازی درگاه و تأیید فروشگاه مشخص شود.</div>
          <Link to="/account" className="mt-6 inline-flex rounded-xl commerce-cta px-6 py-3 font-bold text-white">مشاهده حساب و سفارش‌ها</Link>
        </div> : <div className="rounded-3xl border border-paperline bg-white p-6 sm:p-8">
          <p className="text-xs font-bold text-accent">PC FASTER / CHECKOUT</p>
          <h1 className="mt-2 text-2xl font-black">تکمیل درخواست سفارش</h1>
          <p className="mt-2 text-sm leading-7 text-ink2">قیمت و موجودی نهایی در سرور دوباره بررسی می‌شود. درگاه پرداخت فعلاً فعال نیست.</p>

          {!isCatalogApiConnected() && <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-7 text-amber-900">کاتالوگ از API دریافت نشده است؛ سفارش از اطلاعات محلی ثبت نمی‌شود.</div>}
          {demoItems && <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-7 text-amber-900">سبد شامل محصولات آزمایشی Preview است. این کالاها قابل خرید نیستند و برای تست رابط کاربری استفاده می‌شوند.</div>}
          {!user && !authLoading && <div className="mt-5 rounded-xl border border-paperline bg-paper p-4"><p className="text-sm">برای ثبت درخواست سفارش ابتدا وارد حساب مشتری شوید.</p><Link to="/account" className="mt-3 inline-flex rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white">ورود یا ثبت‌نام</Link></div>}
          {user && addresses.length===0 && <div className="mt-5 rounded-xl border border-paperline bg-paper p-4"><p className="text-sm">برای سفارش ابتدا نشانی تحویل را ثبت کنید.</p><Link to="/account" className="mt-3 inline-flex rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white">ثبت نشانی در حساب کاربری</Link></div>}
          {user && addresses.length>0 && <div className="mt-6">
            <label className="mb-2 block text-sm font-bold">نشانی تحویل</label>
            <select value={addressId} onChange={event=>setAddressId(event.target.value)} className="w-full rounded-xl border border-paperline bg-white px-3 py-3 text-sm">
              {addresses.map(address=><option key={address.id} value={address.id}>{address.title} — {address.province}، {address.city} — {address.receiver} {address.isDefault?"(پیش‌فرض)":""}</option>)}
            </select>
          </div>}
          {items.length>0 && <div className="mt-6 rounded-xl border border-paperline bg-paper p-4">
            <div className="flex items-center justify-between"><b className="text-sm">خلاصه کالاها</b><span className="text-xs text-ink2">{faNum(items.reduce((sum,item)=>sum+item.quantity,0))} عدد</span></div>
            {items.map(item=><div key={item.lineId} className="mt-3 flex items-start justify-between gap-3 text-xs"><span className="leading-6">{item.product.name} × {faNum(item.quantity)}</span><b className="shrink-0">{faNum(item.unitPrice*item.quantity)} تومان</b></div>)}
            <div className="mt-4 border-t border-paperline pt-3 text-xs leading-6 text-ink2">هزینه ارسال پس از بررسی نشانی و روش ارسال توسط فروشگاه تعیین می‌شود. فعلاً هیچ هزینه‌ای دریافت نمی‌شود.</div>
          </div>}
          {error && <div role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
          <button type="button" disabled={!eligible||!user||!addressId||busy||authLoading} onClick={()=>void submitOrder()} className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl commerce-cta font-extrabold text-white disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600">
            {busy?<LoaderCircle className="animate-spin" size={17}/>:<ShieldCheck size={17}/>} ثبت درخواست سفارش (بدون پرداخت)
          </button>
          <p className="mt-3 text-center text-[11px] leading-6 text-ink2">ثبت سفارش فقط با کاتالوگ تأییدشده امکان‌پذیر است. کالاهای آزمایشی و ناموجود در سرور مسدود می‌شوند.</p>
          <Link to="/cart" className="mt-5 block text-center text-sm font-bold text-accent">بازگشت به سبد خرید</Link>
        </div>}
      </div>
    </Container>
  </div>;
}
