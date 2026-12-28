import { dataProvider } from "@/data";
import { Container } from "@/components/ui/primitives";
import { Link, useRoute } from "@/lib/router";

export function EditorialPage(){
 const {path}=useRoute();
 const slug=path.split("/").filter(Boolean).pop()||"";
 const page=dataProvider.getContentPages().find((item:any)=>item.slug===slug);
 if(!page)return <main className="min-h-[55vh] bg-paper py-16 text-ink" dir="rtl"><Container><div className="mx-auto max-w-2xl rounded-3xl border border-paperline bg-white p-8 text-center"><h1 className="text-2xl font-black">{path.startsWith("/services")?"خدمات فروشگاه":"گالری پروژه‌ها"}</h1><p className="mt-4 leading-8 text-ink2">برای جلوگیری از نمایش اطلاعات ساختگی، این بخش تا زمان ثبت و انتشار محتوای واقعی در پنل مدیریت خالی می‌ماند.</p><Link to="/" className="mt-6 inline-flex font-bold text-accent">بازگشت به فروشگاه</Link></div></Container></main>;
 const paragraphs=String(page.body||"").split(/\r?\n/).map((line:string)=>line.trim()).filter(Boolean);
 return <main className="min-h-[65vh] bg-paper py-12 text-ink" dir="rtl"><Container><article className="mx-auto max-w-4xl rounded-3xl border border-paperline bg-white p-6 sm:p-10"><p className="text-xs font-bold text-accent">PC FASTER</p><h1 className="mt-3 text-3xl font-black">{page.title}</h1><div className="mt-7 space-y-4 text-sm leading-9 text-ink2">{paragraphs.map((line:string,i:number)=><p key={i}>{line}</p>)}</div></article></Container></main>;
}
