import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertCircle, LoaderCircle, RefreshCw, Save, Plus, Search } from "lucide-react";
import { apiRequest } from "@/lib/api/client";

type Section = "orders" | "inventory" | "customers" | "reviews" | "discounts" | "content" | "analytics" | "admins";
type Row = Record<string, unknown>;
type NoticeKind = "success" | "error" | "info";

const endpoint: Record<Exclude<Section,"content"|"analytics"|"admins">, string> = {
  orders: "/admin/orders?page=1&per_page=50",
  inventory: "/admin/inventory?page=1&per_page=50",
  customers: "/admin/customers?page=1&per_page=50",
  reviews: "/admin/reviews",
  discounts: "/admin/coupons",
};
const title: Record<Section,string> = {
  orders: "مدیریت سفارش‌ها",
  inventory: "انبار و موجودی",
  customers: "مشتریان",
  reviews: "دیدگاه‌ها و پرسش‌ها",
  discounts: "تخفیف‌ها و کدها",
  content: "محتوا و بنرها",
  analytics: "گزارش‌ها و تحلیل",
  admins: "مدیران و دسترسی‌ها",
};

function asText(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean" || value === 0 || value === 1) return String(value);
  return String(value);
}
function formatNumber(value: unknown): string {
  const number = Number(value);
  return Number.isFinite(number) ? new Intl.NumberFormat("fa-IR").format(number) : asText(value);
}
function statusLabel(value: unknown): string {
  const map: Record<string,string> = {
    awaiting_payment:"در انتظار پرداخت",pending:"در انتظار بررسی",paid:"پرداخت‌شده",processing:"در حال آماده‌سازی",
    shipped:"ارسال‌شده",delivered:"تحویل‌شده",cancelled:"لغوشده",refunded:"بازپرداخت‌شده",
    approved:"تأییدشده",rejected:"ردشده",draft:"پیش‌نویس",published:"منتشرشده",archived:"بایگانی",
  };
  return map[String(value)] || asText(value);
}
function getRows(payload: unknown): Row[] {
  if (!payload || typeof payload !== "object") return [];
  const value = payload as { data?: unknown; results?: unknown };
  if (Array.isArray(value.data)) return value.data as Row[];
  if (Array.isArray(value.results)) return value.results as Row[];
  return [];
}

export function AdminDataModule({ section, onNotice }: { section: Section; onNotice: (kind: NoticeKind, message: string) => void }) {
  const [rows,setRows]=useState<Row[]>([]);
  const [summary,setSummary]=useState<Row>({});
  const [roles,setRoles]=useState<Row[]>([]);
  const [permissions,setPermissions]=useState<Row[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [query,setQuery]=useState("");
  const [busyId,setBusyId]=useState<string|number|null>(null);
  const [coupon,setCoupon]=useState({code:"",type:"fixed",value:"",minimum_order_toman:""});
  const [banner,setBanner]=useState({title:"",slot:"home",description:"",href:"",action_label:"",image_path:""});
  const [page,setPage]=useState({title:"",slug:"",body:"",status:"draft"});
  const [roleSlugs,setRoleSlugs]=useState<Record<string,string>>({});

  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try{
      if(section==="analytics"){
        const result=await apiRequest<Row>("/admin/reports/summary");
        setSummary(result);setRows([]);
      }else if(section==="content"){
        const [banners,pages]=await Promise.all([
          apiRequest<{data:Row[]}>("/admin/banners"),
          apiRequest<{data:Row[]}>("/admin/content/pages"),
        ]);
        setRows([...(banners.data||[]).map(x=>({...x,__kind:"بنر"})),...(pages.data||[]).map(x=>({...x,__kind:"صفحه"}))]);
      }else if(section==="admins"){
        const [adminResult,roleResult]=await Promise.all([
          apiRequest<{data:Row[]}>("/admin/admins"),
          apiRequest<{roles:Row[];permissions:Row[]}>("/admin/roles"),
        ]);
        setRows(adminResult.data||[]);
        setRoles(roleResult.roles||[]);
        setPermissions(roleResult.permissions||[]);
      }else{
        const result=await apiRequest<unknown>(endpoint[section]);
        setRows(getRows(result));
      }
    }catch(cause){
      setError(cause instanceof Error?cause.message:"دریافت اطلاعات ناموفق بود.");
      setRows([]);
    }finally{setLoading(false);}
  },[section]);

  useEffect(()=>{void load();},[load]);

  const perform=async(id:string|number,action:()=>Promise<unknown>,message:string)=>{
    setBusyId(id);setError("");
    try{await action();onNotice("success",message);await load();}
    catch(cause){const m=cause instanceof Error?cause.message:"عملیات ناموفق بود.";setError(m);onNotice("error",m);}
    finally{setBusyId(null);}
  };

  const createCoupon=async(event:FormEvent)=>{
    event.preventDefault();
    await perform("new-coupon",()=>apiRequest("/admin/coupons",{method:"POST",body:JSON.stringify({
      code:coupon.code.trim().toUpperCase(),type:coupon.type,value:Number(coupon.value),
      minimum_order_toman:Number(coupon.minimum_order_toman||0),is_active:true
    })}),"کد تخفیف در سرور ایجاد شد.");
    setCoupon({code:"",type:"fixed",value:"",minimum_order_toman:""});
  };
  const createBanner=async(event:FormEvent)=>{
    event.preventDefault();
    await perform("new-banner",()=>apiRequest("/admin/banners",{method:"POST",body:JSON.stringify({...banner,is_active:true})}),"بنر در سرور ایجاد شد.");
    setBanner({title:"",slot:"home",description:"",href:"",action_label:"",image_path:""});
  };
  const createPage=async(event:FormEvent)=>{
    event.preventDefault();
    await perform("new-page",()=>apiRequest("/admin/content/pages",{method:"POST",body:JSON.stringify(page)}),"صفحه محتوا در سرور ایجاد شد.");
    setPage({title:"",slug:"",body:"",status:"draft"});
  };

  const updateOrderStatus=(row:Row,status:string)=>perform(row.id as number,()=>apiRequest("/admin/orders/"+row.id+"/status",{method:"PATCH",body:JSON.stringify({status})}),"وضعیت سفارش به‌روزرسانی شد.");
  const updateReview=(row:Row,status:string)=>perform(row.id as number,()=>apiRequest("/admin/reviews/"+row.id,{method:"PATCH",body:JSON.stringify({status})}),"وضعیت دیدگاه ذخیره شد.");
  const updateInventory=(row:Row,quantity:number)=>perform(row.id as number,()=>apiRequest("/admin/inventory/"+row.id,{method:"PATCH",body:JSON.stringify({quantity})}),"موجودی در سرور ذخیره شد.");
  const updateAdminRoles=(row:Row)=>perform(row.id as number,()=>apiRequest("/admin/admins/"+row.id+"/roles",{method:"PUT",body:JSON.stringify({roles:(roleSlugs[String(row.id)]||"").split(",").map(x=>x.trim()).filter(Boolean)})}),"نقش‌های مدیر ذخیره شدند.");
  const [inventoryDrafts,setInventoryDrafts]=useState<Record<string,string>>({});
  const filtered=rows.filter(row=>!query||Object.values(row).some(value=>String(value??"").toLocaleLowerCase().includes(query.toLocaleLowerCase())));

  const card="rounded-xl border border-[#e5e5e9] bg-white p-4";
  const field="w-full rounded-lg border border-[#dedee5] bg-white px-3 py-2.5 text-sm text-[#252431] outline-none focus:border-[#8b70f4]";
  const button="inline-flex items-center justify-center gap-2 rounded-lg bg-[#8b70f4] px-3 py-2 text-xs font-bold text-white disabled:opacity-50";
  const heading=(<div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-black text-[#252431]">{title[section]}</h2><p className="mt-1 text-xs text-[#777]">اطلاعات از API و دیتابیس مستقل PC FASTER دریافت می‌شود.</p></div><button className="rounded-lg border border-[#e5e5e9] p-2 text-[#555]" onClick={()=>void load()} aria-label="تازه‌سازی"><RefreshCw size={16}/></button></div>);

  return <section className="space-y-4">
    {heading}
    {error&&<div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"><AlertCircle size={17}/>{error}</div>}
    {section==="analytics"&&<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {Object.entries(summary).map(([key,value])=><article key={key} className={card}><div className="text-xs text-[#777]">{({orders:"کل سفارش‌ها",customers:"مشتریان",products:"محصولات",low_stock_items:"اقلام کم‌موجودی",revenue_toman:"مجموع فروش تأییدشده"} as Record<string,string>)[key]||key}</div><b className="mt-2 block text-2xl text-[#252431]">{key.endsWith("_toman")?formatNumber(value)+" تومان":formatNumber(value)}</b></article>)}
      {!loading&&!Object.keys(summary).length&&<div className={card}>داده‌ای برای گزارش وجود ندارد.</div>}
    </div>}

    {section==="discounts"&&<form onSubmit={createCoupon} className={card}>
      <h3 className="mb-3 text-sm font-black text-[#252431]">ایجاد کد تخفیف</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <input required minLength={3} className={field} placeholder="کد تخفیف" value={coupon.code} onChange={e=>setCoupon(x=>({...x,code:e.target.value}))}/>
        <select className={field} value={coupon.type} onChange={e=>setCoupon(x=>({...x,type:e.target.value}))}><option value="fixed">مبلغ ثابت (تومان)</option><option value="percent">درصدی</option></select>
        <input required type="number" min="0" max={coupon.type==="percent"?100:undefined} className={field} placeholder="مقدار تخفیف" value={coupon.value} onChange={e=>setCoupon(x=>({...x,value:e.target.value}))}/>
        <input type="number" min="0" className={field} placeholder="حداقل مبلغ سفارش" value={coupon.minimum_order_toman} onChange={e=>setCoupon(x=>({...x,minimum_order_toman:e.target.value}))}/>
      </div>
      <button className={button+" mt-3"} disabled={busyId==="new-coupon"}><Plus size={15}/> ایجاد کد تخفیف</button>
    </form>}

    {section==="content"&&<div className="grid gap-4 xl:grid-cols-2">
      <form onSubmit={createBanner} className={card}><h3 className="mb-3 text-sm font-black">افزودن بنر</h3><div className="grid gap-2">
        <input required className={field} placeholder="عنوان بنر" value={banner.title} onChange={e=>setBanner(x=>({...x,title:e.target.value}))}/>
        <input className={field} placeholder="توضیحات" value={banner.description} onChange={e=>setBanner(x=>({...x,description:e.target.value}))}/>
        <input className={field} placeholder="مسیر تصویر (R2 پس از فعال‌سازی)" value={banner.image_path} onChange={e=>setBanner(x=>({...x,image_path:e.target.value}))}/>
        <input className={field} placeholder="لینک مقصد" value={banner.href} onChange={e=>setBanner(x=>({...x,href:e.target.value}))}/>
        <input className={field} placeholder="متن دکمه" value={banner.action_label} onChange={e=>setBanner(x=>({...x,action_label:e.target.value}))}/>
      </div><button className={button+" mt-3"} disabled={busyId==="new-banner"}><Plus size={15}/> ثبت بنر</button></form>
      <form onSubmit={createPage} className={card}><h3 className="mb-3 text-sm font-black">ایجاد صفحه محتوا</h3><div className="grid gap-2">
        <input required className={field} placeholder="عنوان صفحه" value={page.title} onChange={e=>setPage(x=>({...x,title:e.target.value}))}/>
        <input required pattern="[a-z0-9-]+" className={field} placeholder="slug (english-url)" value={page.slug} onChange={e=>setPage(x=>({...x,slug:e.target.value}))}/>
        <textarea rows={5} className={field} placeholder="متن صفحه" value={page.body} onChange={e=>setPage(x=>({...x,body:e.target.value}))}/>
        <select className={field} value={page.status} onChange={e=>setPage(x=>({...x,status:e.target.value}))}><option value="draft">پیش‌نویس</option><option value="published">منتشرشده</option></select>
      </div><button className={button+" mt-3"} disabled={busyId==="new-page"}><Plus size={15}/> ایجاد صفحه</button></form>
    </div>}

    {section==="admins"&&<div className={card}><h3 className="mb-3 text-sm font-black text-[#252431]">مدیران و نقش‌ها</h3><div className="grid gap-2">{roles.map(role=><div key={String(role.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#f7f7fa] p-3 text-xs"><b>{asText(role.name)} · {asText(role.slug)}</b><span className="text-[#777]">{Array.isArray(role.permissions)?role.permissions.length+" مجوز":""}</span></div>)}</div><div className="mt-4 text-xs text-[#777]">فهرست مجوزها: {permissions.map(p=>String(p.slug)).join("، ")}</div>
      <h3 className="mb-3 mt-5 border-t border-[#e5e5e9] pt-4 text-sm font-black text-[#252431]">حساب‌های مدیریتی</h3>
      {loading?<div className="py-6 text-center text-xs text-[#777]">در حال دریافت فهرست مدیران…</div>:rows.length===0?<div className="py-6 text-center text-xs text-[#777]">هنوز مدیر جداگانه‌ای ثبت نشده است.</div>:<div className="space-y-3">{rows.map((row,index)=>{
        const id=String(row.id??index),current=Array.isArray(row.roles)?(row.roles as Row[]).map(role=>String(role.slug)).join(", "):"";
        return <div key={id} className="grid gap-2 rounded-lg bg-[#f7f7fa] p-3 sm:grid-cols-[1fr_2fr_auto] sm:items-center">
          <div><b className="block text-xs">{asText(row.name)}</b><small className="text-[#888]" dir="ltr">{asText(row.email)}</small></div>
          <input className={field} aria-label="شناسه نقش‌ها با ویرگول" placeholder="super-admin, catalog-manager" value={roleSlugs[id]??current} onChange={event=>setRoleSlugs(x=>({...x,[id]:event.target.value}))}/>
          <button type="button" className={button} disabled={busyId===row.id} onClick={()=>void updateAdminRoles(row)}><Save size={14}/> ذخیره نقش</button>
        </div>;
      })}</div>}
    </div>}

    {section!=="analytics"&&section!=="discounts"&&section!=="content"&&section!=="admins"&&<div className={card}>
      <div className="mb-3 flex flex-wrap items-center gap-2"><label className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-[#e5e5e9] px-3 py-2"><Search size={15} className="text-[#888]"/><input className="min-w-0 flex-1 text-sm outline-none" value={query} onChange={e=>setQuery(e.target.value)} placeholder="جستجو در فهرست…"/></label><span className="text-xs text-[#777]">{formatNumber(filtered.length)} مورد</span></div>
      {loading?<div className="flex items-center justify-center gap-2 py-12 text-sm text-[#777]"><LoaderCircle className="animate-spin" size={18}/>در حال دریافت اطلاعات…</div>:filtered.length===0?<div className="py-12 text-center text-sm text-[#777]">موردی برای نمایش وجود ندارد.</div>:
        <div className="overflow-x-auto"><table className="admin-table w-full min-w-[680px]"><thead><tr>
          {(section==="orders"?["شماره سفارش","مشتری","وضعیت","مبلغ","تاریخ","عملیات"]:section==="inventory"?["محصول","SKU","موجودی","رزرو","انبار","عملیات"]:section==="customers"?["مشتری","ایمیل","تلفن","سفارش","وضعیت","عملیات"]:["محصول","کاربر","امتیاز","دیدگاه","وضعیت","عملیات"]).map(x=><th key={x}>{x}</th>)}
        </tr></thead><tbody>
          {filtered.map((row,index)=>{
            const id=String(row.id??index),busy=busyId===row.id;
            if(section==="orders")return <tr key={id}><td dir="ltr">{asText(row.order_number)}</td><td>{asText(row.customer_name)}</td><td>{statusLabel(row.status)}</td><td>{formatNumber(row.total_toman)} تومان</td><td>{asText(row.created_at)}</td><td><select disabled={busy} className={field} value={String(row.status||"")} onChange={e=>void updateOrderStatus(row,e.target.value)}>{["awaiting_payment","paid","processing","shipped","delivered","cancelled","refunded"].map(s=><option key={s} value={s}>{statusLabel(s)}</option>)}</select></td></tr>;
            if(section==="inventory")return <tr key={id}><td>{asText(row.product_name)}</td><td dir="ltr">{asText(row.sku)}</td><td>{formatNumber(row.quantity)}</td><td>{formatNumber(row.reserved_quantity)}</td><td>{asText(row.warehouse_name)}</td><td><div className="flex items-center gap-1"><input aria-label="موجودی جدید" className={field} type="number" min="0" value={inventoryDrafts[id]??String(row.quantity??0)} onChange={e=>setInventoryDrafts(x=>({...x,[id]:e.target.value}))}/><button className={button} disabled={busy} onClick={()=>void updateInventory(row,Number(inventoryDrafts[id]??row.quantity))}><Save size={14}/></button></div></td></tr>;
            if(section==="customers")return <tr key={id}><td>{asText(row.name)}</td><td dir="ltr">{asText(row.email)}</td><td dir="ltr">{asText(row.phone)}</td><td>{formatNumber(row.orders_count)}</td><td>{row.is_active?"فعال":"غیرفعال"}</td><td><button className={button} disabled={busy} onClick={()=>void perform(row.id as number,()=>apiRequest("/admin/customers/"+row.id,{method:"PATCH",body:JSON.stringify({is_active:!Boolean(row.is_active)})}),"وضعیت حساب مشتری تغییر کرد.")}>{row.is_active?"غیرفعال‌سازی":"فعال‌سازی"}</button></td></tr>;
            return <tr key={id}><td>{asText(row.product_name)}</td><td>{asText(row.customer_name)}</td><td>{formatNumber(row.rating)}</td><td className="max-w-[260px] truncate">{asText(row.body)}</td><td>{statusLabel(row.status)}</td><td><select className={field} disabled={busy} value={String(row.status||"pending")} onChange={e=>void updateReview(row,e.target.value)}><option value="pending">در انتظار بررسی</option><option value="approved">تأیید</option><option value="rejected">رد</option></select></td></tr>;
          })}
        </tbody></table></div>}
    </div>}

    {(section==="discounts"||section==="content")&&<div className={card}>
      <div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-black text-[#252431]">محتوای ثبت‌شده</h3><span className="text-xs text-[#777]">{formatNumber(rows.length)} مورد</span></div>
      {loading?<div className="py-8 text-center text-xs text-[#777]">در حال دریافت…</div>:rows.length===0?<div className="py-8 text-center text-xs text-[#777]">هنوز داده‌ای ثبت نشده است.</div>:<div className="space-y-2">{rows.map((row,i)=><div key={String(row.id??i)} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#f7f7fa] p-3 text-xs"><div><b>{asText(row.code||row.title||row.name)}</b><small className="mr-2 text-[#888]">{asText(row.__kind||row.type||row.status)}</small></div><span>{row.type==="percent"?formatNumber(row.value)+"٪":row.value!==undefined?formatNumber(row.value)+" تومان":asText(row.is_active?"فعال":"غیرفعال")}</span></div>)}</div>}
    </div>}
  </section>;
}
