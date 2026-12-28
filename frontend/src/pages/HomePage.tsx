import { useEffect } from "react";
import { dataProvider } from "@/data";
import { SectionRenderer } from "@/components/sections/registry";
import { useRoute } from "@/lib/router";

export function HomePage() {
  const sections = dataProvider.getHomepageSections();
  const { anchor } = useRoute();
  useEffect(() => { if (anchor) setTimeout(() => document.getElementById(anchor)?.scrollIntoView({ block: "start" }), 80); }, []); // eslint-disable-line
  if (!sections.length) {
    return <section className="grid min-h-[45vh] place-items-center bg-bg px-5 py-16 text-center text-text" dir="rtl">
      <div className="max-w-xl">
        <h1 className="text-xl font-black">به PC FASTER خوش آمدید</h1>
        <p className="mt-3 text-sm leading-7 text-muted">محتوای صفحه اصلی هنوز توسط مدیریت فروشگاه منتشر نشده است. پس از تنظیم و انتشار بخش‌ها در پنل، این صفحه به‌صورت خودکار نمایش داده می‌شود.</p>
      </div>
    </section>;
  }
  return <>{sections.map((s) => <SectionRenderer key={s.id} section={s} />)}</>;
}
