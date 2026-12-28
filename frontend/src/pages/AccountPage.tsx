import { useEffect, useState, type FormEvent } from "react";
import { Bell, MapPin, Package, Heart, UserRound, ShieldAlert, ShoppingCart, LockKeyhole, LogOut, Plus, Trash2, Check, LoaderCircle, RefreshCw } from "lucide-react";
import { Container } from "@/components/ui/primitives";
import { Link } from "@/lib/router";
import { useStore } from "@/lib/store";
import { useAuth, type Address } from "@/lib/auth";
import { apiRequest } from "@/lib/api/client";
import { faNum } from "@/lib/format";

const tabs = [
  ["overview", "خلاصه حساب", UserRound],
  ["profile", "اطلاعات حساب", LockKeyhole],
  ["addresses", "آدرس‌های من", MapPin],
  ["orders", "سفارش‌های من", Package],
  ["notifications", "اعلان‌ها", Bell],
] as const;
type Tab = typeof tabs[number][0];
type CustomerOrder = {
  id: number;
  order_number: string;
  status: string;
  subtotal_toman: number;
  discount_toman: number;
  shipping_toman: number;
  total_toman: number;
  created_at: string;
};
type Profile = { name: string; phone: string; first_name: string; last_name: string; birth_date: string; marketing_opt_in: boolean };
const emptyAddress = (): Omit<Address, "id"> => ({
  title: "خانه", receiver: "", phone: "", province: "", city: "", detail: "", postalCode: "", isDefault: false,
});
const orderStatus: Record<string, string> = {
  pending: "در انتظار بررسی", awaiting_payment: "در انتظار پرداخت", paid: "پرداخت‌شده",
  processing: "در حال آماده‌سازی", shipped: "ارسال‌شده", delivered: "تحویل‌شده",
  cancelled: "لغوشده", refunded: "بازپرداخت‌شده",
};

export function AccountPage() {
  const { wishlist, cartCount } = useStore();
  const { user, addresses, notices, loading, login, logout, register, addAddress, removeAddress, setDefaultAddress, markNoticeRead, markAllRead, refresh } = useAuth();
  const [tab, setTab] = useState<Tab>("overview");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [profile, setProfile] = useState<Profile>({ name: "", phone: "", first_name: "", last_name: "", birth_date: "", marketing_opt_in: false });
  const [profileBusy, setProfileBusy] = useState(false);
  const [addressForm, setAddressForm] = useState<Omit<Address, "id">>(emptyAddress);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addressBusy, setAddressBusy] = useState(false);
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [ordersBusy, setOrdersBusy] = useState(false);
  const [ordersError, setOrdersError] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    setProfile({ name: user.name, phone: user.phone, first_name: user.name.split(" ")[0] || "", last_name: user.name.split(" ").slice(1).join(" "), birth_date: "", marketing_opt_in: false });
  }, [user]);

  useEffect(() => {
    if (!user || tab !== "orders") return;
    let active = true;
    setOrdersBusy(true); setOrdersError("");
    apiRequest<{ data: CustomerOrder[] }>("/customer/orders")
      .then(result => { if (active) setOrders(result.data || []); })
      .catch(cause => { if (active) setOrdersError(cause instanceof Error ? cause.message : "دریافت سفارش‌ها ناموفق بود."); })
      .finally(() => { if (active) setOrdersBusy(false); });
    return () => { active = false; };
  }, [user, tab]);

  const submitAuth = async (event: FormEvent) => {
    event.preventDefault(); setAuthBusy(true); setAuthError(""); setMessage("");
    try {
      const success = authMode === "login"
        ? await login(authEmail.trim(), authPassword)
        : await register(authName.trim(), authEmail.trim(), authPassword);
      if (!success) {
        setAuthError(authMode === "login" ? "ایمیل یا رمز عبور صحیح نیست." : "ثبت‌نام انجام نشد؛ ایمیل ممکن است قبلاً ثبت شده باشد یا رمز عبور شرایط لازم را نداشته باشد.");
        return;
      }
      setAuthPassword("");
      setMessage(authMode === "login" ? "با موفقیت وارد حساب شدید." : "حساب کاربری با موفقیت ایجاد شد.");
    } finally { setAuthBusy(false); }
  };

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault(); setProfileBusy(true); setError(""); setMessage("");
    try {
      await apiRequest("/customer/profile", { method: "PUT", body: JSON.stringify(profile) });
      await refresh(); setMessage("اطلاعات حساب ذخیره شد.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "ذخیره پروفایل ناموفق بود."); }
    finally { setProfileBusy(false); }
  };

  const saveAddress = async (event: FormEvent) => {
    event.preventDefault(); setAddressBusy(true); setError(""); setMessage("");
    try {
      await addAddress(addressForm); setAddressForm(emptyAddress()); setShowAddressForm(false); setMessage("نشانی با موفقیت ذخیره شد.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "ذخیره نشانی ناموفق بود."); }
    finally { setAddressBusy(false); }
  };

  const runAction = async (action: () => Promise<void>, successText: string) => {
    setError(""); setMessage("");
    try { await action(); setMessage(successText); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "عملیات ناموفق بود."); }
  };

  const unread = notices.filter(item => item.unread).length;

  return <div className="commerce-light-page min-h-[70vh] bg-paper pb-12 text-ink" dir="rtl">
    <div className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-center text-xs leading-6 text-amber-900">
      {user ? "نشست مشتری از API مستقل PC FASTER دریافت شده است. اطلاعات حساب و نشانی‌ها در سرور ذخیره می‌شوند." : "برای دسترسی به سفارش‌ها و نشانی‌های خود وارد حساب شوید یا حساب جدید بسازید."}
    </div>
    <div className="border-b border-paperline bg-white"><Container className="py-5"><p className="text-xs font-bold text-accent">PC FASTER / MY ACCOUNT</p><h1 className="mt-1 text-2xl font-black">حساب کاربری من</h1><p className="mt-2 text-sm text-ink2">مدیریت پروفایل، نشانی‌ها، سفارش‌ها و اعلان‌ها</p></Container></div>
    <Container className="grid gap-5 py-6 lg:grid-cols-[250px_1fr]">
      <aside className="h-fit overflow-hidden rounded-2xl border border-paperline bg-white">
        <div className="bg-[#F0F7FA] p-5"><div className="grid h-11 w-11 place-items-center rounded-full bg-accent/10 text-accent"><UserRound size={20}/></div><b className="mt-3 block">{user?.name || "حساب مشتری"}</b><span className="mt-1 block text-xs text-ink2">{user?.email || (loading ? "در حال بررسی نشست…" : "برای ورود اقدام کنید")}</span></div>
        <nav className="p-2">{tabs.map(([id,label,Icon]) => <button key={id} onClick={() => setTab(id)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-right text-sm font-bold transition ${tab===id?'bg-accent/10 text-accent':'text-ink2 hover:bg-paper'}`}><Icon size={18}/>{label}{id==="notifications"&&unread>0&&<span className="mr-auto rounded-full bg-[#EF4056] px-2 py-0.5 text-[10px] text-white">{faNum(unread)}</span>}</button>)}</nav>
        {user && <div className="border-t border-paperline p-3"><button onClick={() => void runAction(logout,"از حساب خارج شدید.")} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold text-rose-600 hover:bg-rose-50"><LogOut size={17}/> خروج از حساب</button></div>}
      </aside>

      <section className="min-w-0 rounded-2xl border border-paperline bg-white p-5 shadow-sm sm:p-7">
        {message && <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}
        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
        {loading ? <div className="flex items-center justify-center gap-3 py-14 text-sm text-ink2"><LoaderCircle className="animate-spin" size={20}/> در حال بررسی حساب مشتری…</div> : !user ? <>
          {tab === "overview" ? <div>
            <div className="flex items-center gap-3"><ShieldAlert className="text-amber-600" size={25}/><div><h2 className="text-xl font-black">{authMode === "login" ? "ورود به حساب مشتری" : "ایجاد حساب مشتری"}</h2><p className="mt-1 text-sm text-ink2">حساب مشتری از نشست مدیریت جداست و اطلاعات محرمانه در کوکی HttpOnly نگهداری می‌شود.</p></div></div>
            <form onSubmit={submitAuth} className="mt-6 grid max-w-xl gap-4">
              {authMode === "register" && <label className="grid gap-1.5 text-sm font-bold">نام و نام خانوادگی<input required minLength={2} value={authName} onChange={e=>setAuthName(e.target.value)} className="rounded-xl border border-paperline bg-white px-3 py-3 font-normal"/></label>}
              <label className="grid gap-1.5 text-sm font-bold">ایمیل<input type="email" required autoComplete="email" dir="ltr" value={authEmail} onChange={e=>setAuthEmail(e.target.value)} className="rounded-xl border border-paperline bg-white px-3 py-3 text-left font-normal"/></label>
              <label className="grid gap-1.5 text-sm font-bold">رمز عبور<input type="password" required minLength={authMode==="register"?10:1} autoComplete={authMode==="register"?"new-password":"current-password"} dir="ltr" value={authPassword} onChange={e=>setAuthPassword(e.target.value)} className="rounded-xl border border-paperline bg-white px-3 py-3 text-left font-normal"/></label>
              {authError && <p className="text-sm text-rose-600" role="alert">{authError}</p>}
              <button disabled={authBusy} className="inline-flex items-center justify-center gap-2 rounded-xl commerce-cta px-5 py-3 font-bold text-white disabled:opacity-60">{authBusy?<LoaderCircle className="animate-spin" size={17}/>:<LockKeyhole size={17}/>} {authMode==="login"?"ورود امن":"ثبت‌نام"}</button>
            </form>
            <button onClick={()=>{setAuthMode(v=>v==="login"?"register":"login");setAuthError("");}} className="mt-4 text-sm font-bold text-accent">{authMode==="login"?"حساب ندارید؟ ثبت‌نام کنید":"قبلاً حساب ساخته‌اید؟ وارد شوید"}</button>
          </div> : <div className="rounded-xl border border-amber-200 bg-amber-50 p-5"><h2 className="text-lg font-black">برای مشاهده این بخش وارد شوید</h2><p className="mt-2 text-sm leading-7 text-amber-900">اطلاعات مشتری فقط پس از احراز هویت از API نمایش داده می‌شود.</p><button onClick={()=>setTab("overview")} className="mt-4 rounded-xl bg-accent px-4 py-2 text-sm font-bold text-white">ورود یا ثبت‌نام</button></div>}
        </> : <>
          {tab === "overview" && <div>
            <div className="flex items-center gap-3"><ShieldAlert className="text-accent" size={25}/><div><h2 className="text-xl font-black">خوش آمدید، {user.name}</h2><p className="mt-1 text-sm text-ink2">خلاصه اطلاعات واقعی حساب شما</p></div></div>
            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl border border-paperline bg-paper p-4"><Heart className="text-accent"/><p className="mt-3 text-xs text-ink2">علاقه‌مندی‌های مرورگر</p><b className="mt-1 block text-2xl">{faNum(wishlist.length)}</b><p className="mt-1 text-[11px] text-ink2">فهرست محلی همین دستگاه</p></div>
              <div className="rounded-xl border border-paperline bg-paper p-4"><ShoppingCart className="text-accent"/><p className="mt-3 text-xs text-ink2">اقلام سبد خرید</p><b className="mt-1 block text-2xl">{faNum(cartCount)}</b><p className="mt-1 text-[11px] text-ink2">سبد فعلی مرورگر</p></div>
              <div className="rounded-xl border border-paperline bg-paper p-4"><MapPin className="text-accent"/><p className="mt-3 text-xs text-ink2">نشانی‌های ذخیره‌شده</p><b className="mt-1 block text-2xl">{faNum(addresses.length)}</b><p className="mt-1 text-[11px] text-ink2">ذخیره در دیتابیس مشتری</p></div>
            </div>
            <div className="mt-6 rounded-xl border border-paperline p-4"><div className="flex items-center justify-between"><b>اطلاعات حساب</b><button onClick={()=>setTab("profile")} className="text-xs font-bold text-accent">ویرایش اطلاعات</button></div><p className="mt-3 text-sm text-ink2">{user.email} · {user.phone || "شماره تلفن ثبت نشده"}</p></div>
            <Link to="/products" className="mt-5 inline-flex rounded-xl bg-accent px-5 py-3 text-sm font-bold text-white">مشاهده محصولات</Link>
          </div>}

          {tab === "profile" && <div><h2 className="text-xl font-black">اطلاعات حساب کاربری</h2><p className="mt-1 text-sm text-ink2">اطلاعات پروفایل را در سرور به‌روزرسانی کنید.</p>
            <form onSubmit={saveProfile} className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-bold">نام نمایشی<input required minLength={2} value={profile.name} onChange={e=>setProfile(v=>({...v,name:e.target.value}))} className="rounded-xl border border-paperline px-3 py-3 font-normal"/></label>
              <label className="grid gap-1.5 text-sm font-bold">ایمیل<input readOnly value={user.email} dir="ltr" className="rounded-xl border border-paperline bg-paper px-3 py-3 text-left font-normal"/></label>
              <label className="grid gap-1.5 text-sm font-bold">شماره تلفن<input value={profile.phone} onChange={e=>setProfile(v=>({...v,phone:e.target.value}))} dir="ltr" className="rounded-xl border border-paperline px-3 py-3 text-left font-normal"/></label>
              <label className="grid gap-1.5 text-sm font-bold">تاریخ تولد<input type="date" value={profile.birth_date} onChange={e=>setProfile(v=>({...v,birth_date:e.target.value}))} className="rounded-xl border border-paperline px-3 py-3 font-normal"/></label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={profile.marketing_opt_in} onChange={e=>setProfile(v=>({...v,marketing_opt_in:e.target.checked}))}/> دریافت خبرهای فروشگاه و پیشنهادها</label>
              <div className="sm:col-span-2"><button disabled={profileBusy} className="inline-flex items-center gap-2 rounded-xl commerce-cta px-5 py-3 text-sm font-bold text-white">{profileBusy?<LoaderCircle className="animate-spin" size={16}/>:<Check size={16}/>} ذخیره تغییرات</button></div>
            </form>
          </div>}

          {tab === "addresses" && <div><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black">نشانی‌های من</h2><p className="mt-1 text-sm text-ink2">نشانی‌ها فقط برای همین حساب ذخیره می‌شوند.</p></div><button onClick={()=>setShowAddressForm(v=>!v)} className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white"><Plus size={16}/> افزودن نشانی</button></div>
            {showAddressForm && <form onSubmit={saveAddress} className="mt-5 grid gap-3 rounded-xl border border-paperline bg-paper p-4 sm:grid-cols-2">
              {([["title","عنوان نشانی"],["receiver","نام گیرنده"],["phone","شماره تلفن"],["province","استان"],["city","شهر"],["postalCode","کد پستی"]] as const).map(([key,label])=><label key={key} className="grid gap-1 text-xs font-bold">{label}<input required value={addressForm[key]} onChange={e=>setAddressForm(v=>({...v,[key]:e.target.value}))} className="rounded-lg border border-paperline bg-white px-3 py-2.5 text-sm font-normal"/></label>)}
              <label className="grid gap-1 text-xs font-bold sm:col-span-2">نشانی کامل<textarea required rows={3} value={addressForm.detail} onChange={e=>setAddressForm(v=>({...v,detail:e.target.value}))} className="rounded-lg border border-paperline bg-white px-3 py-2.5 text-sm font-normal"/></label>
              <label className="flex items-center gap-2 text-xs sm:col-span-2"><input type="checkbox" checked={addressForm.isDefault} onChange={e=>setAddressForm(v=>({...v,isDefault:e.target.checked}))}/> نشانی پیش‌فرض</label>
              <div className="flex gap-2 sm:col-span-2"><button disabled={addressBusy} className="rounded-lg commerce-cta px-4 py-2 text-sm font-bold text-white">{addressBusy?"در حال ذخیره…":"ذخیره نشانی"}</button><button type="button" onClick={()=>setShowAddressForm(false)} className="rounded-lg border border-paperline px-4 py-2 text-sm font-bold">انصراف</button></div>
            </form>}
            <div className="mt-5 space-y-3">{addresses.length===0?<div className="rounded-xl bg-paper p-6 text-center text-sm text-ink2">هنوز نشانی‌ای ثبت نکرده‌اید.</div>:addresses.map(address=><AddressCard key={address.id} address={address} onDefault={()=>void runAction(()=>setDefaultAddress(address.id),"نشانی پیش‌فرض تغییر کرد.")} onDelete={()=>{if(window.confirm("این نشانی حذف شود؟"))void runAction(()=>removeAddress(address.id),"نشانی حذف شد.");}}/>)}</div>
          </div>}

          {tab === "orders" && <div><div className="flex items-center justify-between"><div><h2 className="text-xl font-black">سفارش‌های من</h2><p className="mt-1 text-sm text-ink2">فهرست سفارش‌ها از دیتابیس دریافت می‌شود.</p></div><button onClick={()=>setTab("overview")} className="inline-flex items-center gap-2 text-xs font-bold text-accent"><RefreshCw size={15}/> بازگشت</button></div>
            {ordersBusy?<div className="py-12 text-center text-sm text-ink2"><LoaderCircle className="mx-auto mb-2 animate-spin"/>در حال دریافت سفارش‌ها…</div>:ordersError?<div role="alert" className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{ordersError}</div>:orders.length===0?<div className="mt-5 rounded-xl bg-paper p-6 text-center text-sm text-ink2">هنوز سفارشی برای این حساب ثبت نشده است.</div>:<div className="mt-5 overflow-x-auto"><table className="w-full min-w-[620px] text-sm"><thead className="bg-paper text-right text-xs text-ink2"><tr><th className="p-3">شماره سفارش</th><th className="p-3">تاریخ</th><th className="p-3">وضعیت</th><th className="p-3">مبلغ</th></tr></thead><tbody>{orders.map(order=><tr key={order.id} className="border-b border-paperline"><td className="p-3 font-bold" dir="ltr">{order.order_number}</td><td className="p-3">{new Date(order.created_at).toLocaleDateString("fa-IR")}</td><td className="p-3">{orderStatus[order.status]||order.status}</td><td className="p-3 font-bold">{faNum(order.total_toman)} تومان</td></tr>)}</tbody></table></div>}
          </div>}

          {tab === "notifications" && <div><div className="flex items-center justify-between"><div><h2 className="text-xl font-black">اعلان‌ها</h2><p className="mt-1 text-sm text-ink2">{faNum(unread)} اعلان خوانده‌نشده</p></div><button onClick={()=>void runAction(markAllRead,"تمام اعلان‌ها خوانده شدند.")} disabled={!unread} className="text-xs font-bold text-accent disabled:opacity-40">خواندن همه</button></div>
            <div className="mt-5 space-y-3">{notices.length===0?<div className="rounded-xl bg-paper p-6 text-center text-sm text-ink2">اعلانی برای نمایش وجود ندارد.</div>:notices.map(notice=><button key={notice.id} onClick={()=>notice.unread&&void runAction(()=>markNoticeRead(notice.id),"اعلان خوانده شد.")} className={`block w-full rounded-xl border p-4 text-right ${notice.unread?"border-accent/30 bg-accent/5":"border-paperline bg-white"}`}><div className="flex items-center justify-between gap-3"><b className="text-sm">{notice.title}</b>{notice.unread&&<span className="h-2 w-2 rounded-full bg-accent"/>}</div><p className="mt-2 text-xs leading-6 text-ink2">{notice.body}</p><small className="mt-2 block text-[10px] text-ink2">{new Date(notice.date).toLocaleString("fa-IR")}</small></button>)}</div>
          </div>}
        </>}
      </section>
    </Container>
  </div>;
}

function AddressCard({ address, onDefault, onDelete }: { address: Address; onDefault: () => void; onDelete: () => void }) {
  return <article className="rounded-xl border border-paperline p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><MapPin size={17} className="text-accent"/><b>{address.title}</b>{address.isDefault&&<span className="rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700">پیش‌فرض</span>}</div><div className="flex gap-2"><button onClick={onDefault} disabled={address.isDefault} className="text-xs font-bold text-accent disabled:opacity-40">انتخاب پیش‌فرض</button><button onClick={onDelete} className="text-xs font-bold text-rose-600"><Trash2 size={13} className="inline"/> حذف</button></div></div><p className="mt-2 text-xs leading-6 text-ink2">{address.province}، {address.city}، {address.detail}</p><small className="text-[11px] text-ink2">{address.receiver} · {address.phone} · کد پستی {address.postalCode}</small></article>;
}
