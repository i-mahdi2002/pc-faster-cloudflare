import { dataProvider } from "@/data";
import { Container } from "@/components/ui/primitives";
import { Link, useRoute } from "@/lib/router";

function EmptyContent({title,description}:{title:string;description:string}){
 return <main className="min-h-[55vh] bg-paper py-16 text-ink" dir="rtl"><Container><div className="mx-auto max-w-2xl rounded-3xl border border-paperline bg-white p-8 text-center"><p className="text-xs font-black tracking-widest text-accent">PC FASTER</p><h1 className="mt-3 text-2xl font-black">{title}</h1><p className="mt-4 leading-8 text-ink2">{description}</p><Link to="/" className="mt-6 inline-flex rounded-xl commerce-cta px-6 py-3 font-bold text-white">بازگشت به فروشگاه</Link></div></Container></main>;
}
export function ContentPage(){
 const {path}=useRoute();
 if(["/login","/register","/forgot-password"].includes(path))return <EmptyContent title="حساب کاربری" description="برای ورود، ثبت‌نام و مدیریت سفارش‌ها از بخش حساب کاربری استفاده کنید." />;
 if(path==="/contact"){
  const s=dataProvider.getSiteSettings();
  const values=[s.contact.phones[0],s.contact.email,s.contact.address].filter(Boolean);
  return <main className="min-h-[55vh] bg-paper py-16 text-ink" dir="rtl"><Container><div className="mx-auto max-w-2xl rounded-3xl border border-paperline bg-white p-8"><h1 className="text-2xl font-black">ارتباط با PC FASTER</h1>{values.length?<div className="mt-5 space-y-3 text-sm leading-8">{s.contact.phones[0]&&<p>تلفن: {s.contact.phones[0]}</p>}{s.contact.email&&<p>ایمیل: {s.contact.email}</p>}{s.contact.address&&<p>نشانی: {s.contact.address}</p>}</div>:<p className="mt-4 text-sm leading-8 text-ink2">اطلاعات تماس فروشگاه هنوز در پنل مدیریت ثبت نشده است.</p>}<Link to="/" className="mt-6 inline-flex font-bold text-accent">بازگشت به فروشگاه</Link></div></Container></main>;
 }
 const slug=path.split("/").filter(Boolean).pop()||"";
 const page=dataProvider.getContentPages().find((item:any)=>item.slug===slug);
 if(page){
  const paragraphs=String(page.body||"").split(/\r?\n/).map((line:string)=>line.trim()).filter(Boolean);
  return <main className="min-h-[65vh] bg-paper py-12 text-ink" dir="rtl"><Container><article className="mx-auto max-w-4xl rounded-3xl border border-paperline bg-white p-6 sm:p-10"><p className="text-xs font-bold text-accent">PC FASTER / راهنمای فروشگاه</p><h1 className="mt-3 text-3xl font-black">{page.title}</h1><div className="mt-7 space-y-4 text-sm leading-9 text-ink2">{paragraphs.map((line:string,i:number)=><p key={i}>{line}</p>)}</div></article></Container></main>;
 }
 const title=path.startsWith("/magazine")?"مجله و راهنماها":path.startsWith("/services")?"خدمات فروشگاه":path.startsWith("/gallery")?"گالری پروژه‌ها":"صفحه موردنظر";
 return <EmptyContent title={title} description="برای جلوگیری از نمایش محتوای ساختگی، این بخش تا زمان ثبت و انتشار محتوای واقعی در پنل مدیریت نمایش داده نمی‌شود." />;
}
