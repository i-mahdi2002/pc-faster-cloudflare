import { useState, type FormEvent } from "react";
import { Copy, ShieldCheck, KeyRound, LoaderCircle, CheckCircle2 } from "lucide-react";
import { Container } from "@/components/ui/primitives";
import { apiRequest } from "@/lib/api/client";
import { Link } from "@/lib/router";

function createToken(){
 const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);
 return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
}
export function BootstrapPage(){
 const [token,setToken]=useState(createToken);
 const [name,setName]=useState("مدیر اصلی PC FASTER");
 const [email,setEmail]=useState("mmqb2002@gmail.com");
 const [password,setPassword]=useState("");
 const [confirm,setConfirm]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState(false),[copied,setCopied]=useState(false);
 const submit=async(e:FormEvent)=>{
  e.preventDefault();setError("");
  if(password.length<16){setError("رمز عبور باید حداقل ۱۶ کاراکتر باشد.");return;}
  if(password!==confirm){setError("تکرار رمز عبور مطابقت ندارد.");return;}
  setBusy(true);
  try{
   await apiRequest("/admin/bootstrap",{method:"POST",headers:{"X-Admin-Bootstrap-Token":token},body:JSON.stringify({name,email,password})});
   setDone(true);setPassword("");setConfirm("");
  }catch(e){setError(e instanceof Error?e.message:"راه‌اندازی حساب مالک ناموفق بود.");}
  finally{setBusy(false);}
 };
 const copy=async()=>{try{await navigator.clipboard.writeText(token);setCopied(true);}catch{setCopied(false);}};
 return <div dir="rtl" className="min-h-screen bg-paper py-10 text-ink"><Container><div className="mx-auto max-w-2xl rounded-3xl border border-paperline bg-white p-6 shadow-sm sm:p-8"><div className="flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-accent/10 text-accent"><ShieldCheck size={24}/></span><div><p className="text-xs font-bold text-accent">PC FASTER / SECURE SETUP</p><h1 className="mt-1 text-2xl font-black">راه‌اندازی مالک فروشگاه</h1></div></div>
 {done?<div className="mt-7 rounded-2xl bg-emerald-50 p-5 text-emerald-800"><CheckCircle2 size={26}/><h2 className="mt-3 text-lg font-black">حساب مالک ایجاد شد</h2><p className="mt-2 text-sm leading-7">توکن راه‌اندازی پس از ثبت موفق برای همیشه غیرفعال می‌شود. اکنون با ایمیل مالک وارد پنل مدیریت شوید.</p><Link to="/admin" className="mt-4 inline-flex rounded-xl bg-accent px-5 py-3 font-bold text-white">ورود به پنل مدیریت</Link></div>:<>
 <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-7 text-amber-900"><b>یک مرحله امنیتی لازم است:</b> مقدار زیر را در Cloudflare برای Worker با نام <code>pc-faster-store-preview-api</code> به‌عنوان Secret با نام <code>BOOTSTRAP_TOKEN</code> ثبت کن. این مقدار فقط برای ایجاد اولین Super Admin است و پس از موفقیت دیگر قابل استفاده نخواهد بود.</div>
 <div className="mt-4 rounded-xl border border-paperline bg-paper p-3"><div className="flex items-center justify-between gap-2"><label className="text-xs font-bold">توکن یک‌بارمصرف راه‌اندازی</label><button type="button" onClick={()=>void copy()} className="inline-flex items-center gap-1 text-xs font-bold text-accent"><Copy size={14}/>{copied?"کپی شد":"کپی توکن"}</button></div><code dir="ltr" className="mt-2 block break-all text-sm">{token}</code><button type="button" onClick={()=>{setToken(createToken());setCopied(false);}} className="mt-2 text-xs text-ink2 underline">تولید توکن جدید</button></div>
 <form onSubmit={submit} className="mt-6 space-y-4"><label className="block text-sm font-bold">نام مالک<input required minLength={2} className="admin-field mt-2 w-full" value={name} onChange={e=>setName(e.target.value)}/></label><label className="block text-sm font-bold">ایمیل مالک<input type="email" required className="admin-field mt-2 w-full" value={email} onChange={e=>setEmail(e.target.value)} dir="ltr"/></label><label className="block text-sm font-bold">رمز عبور قوی<input type="password" required minLength={16} autoComplete="new-password" className="admin-field mt-2 w-full" value={password} onChange={e=>setPassword(e.target.value)} dir="ltr"/><small className="mt-1 block font-normal text-ink2">حداقل ۱۶ کاراکتر؛ این رمز در دیتابیس به‌صورت PBKDF2 هش می‌شود.</small></label><label className="block text-sm font-bold">تکرار رمز عبور<input type="password" required minLength={16} autoComplete="new-password" className="admin-field mt-2 w-full" value={confirm} onChange={e=>setConfirm(e.target.value)} dir="ltr"/></label>{error&&<p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}<button disabled={busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl commerce-cta font-extrabold text-white">{busy?<><LoaderCircle className="animate-spin" size={18}/>در حال ایجاد حساب…</>:<><KeyRound size={17}/>ایجاد حساب Super Admin</>}</button></form></>}
 <p className="mt-6 text-center text-xs text-ink2">این مسیر فقط برای Preview است. راه‌اندازی مالک Production جداگانه و پس از تست کامل انجام می‌شود.</p></div></Container></div>;
}
