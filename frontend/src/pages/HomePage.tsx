import { useEffect } from "react";
import { dataProvider } from "@/data";
import { SectionRenderer } from "@/components/sections/registry";
import { Container, Img } from "@/components/ui/primitives";
import { useRoute, Link } from "@/lib/router";

export function HomePage() {
  const sections = dataProvider.getHomepageSections();
  const banners = dataProvider.getBanners();
  const { anchor } = useRoute();
  useEffect(() => { if (anchor) setTimeout(() => document.getElementById(anchor)?.scrollIntoView({ block: "start" }), 80); }, []); // eslint-disable-line
  if (!sections.length) return <main className="min-h-[65vh] bg-paper py-16 text-ink" dir="rtl"><Container><div className="mx-auto max-w-3xl text-center"><p className="text-xs font-bold tracking-widest text-accent">PC FASTER</p><h1 className="mt-3 text-3xl font-black">فروشگاه قطعات و تجهیزات کامپیوتر</h1><p className="mt-4 leading-8 text-ink2">کاتالوگ و محتوای صفحه اصلی پس از ثبت و تأیید در پنل مدیریت نمایش داده می‌شود. در حال حاضر هیچ محصول تأییدشده‌ای برای فروش عمومی منتشر نشده است.</p><Link to="/products" className="mt-6 inline-flex rounded-xl commerce-cta px-6 py-3 font-bold text-white">مشاهده کاتالوگ</Link></div>{banners.length>0&&<div className="mt-10 grid gap-4 md:grid-cols-2">{banners.map((banner:any)=><Link key={banner.id} to={banner.href||"/products"} className="overflow-hidden rounded-2xl border border-paperline bg-white"><Img src={banner.image_path} className="h-52 w-full object-cover"/><div className="p-5"><h2 className="font-black">{banner.title}</h2><p className="mt-2 text-sm text-ink2">{banner.description}</p></div></Link>)}</div>}{dataProvider.getCategories().length>0&&<div className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{dataProvider.getCategories().map(category=><Link key={category.id} to={category.href||("/category/"+category.slug)} className="rounded-2xl border border-paperline bg-white p-4 text-center"><b>{category.title}</b></Link>)}</div>}</Container></main>;
  return <>{sections.map((s) => <SectionRenderer key={s.id} section={s} />)}</>;
}
