import { useEffect, useState } from "react";
import { dataProvider, setRemoteCatalog, setRemoteHomepageSections, setRemoteStorefront, setRemoteContentPages } from "@/data";
import type { Category, Product } from "@/data/types";
import { RouterProvider, useRoute } from "@/lib/router";
import { StoreProvider } from "@/lib/store";
import { AuthProvider } from "@/lib/auth";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { Panels } from "@/components/layout/Panels";
import { HomePage } from "@/pages/HomePage";
import { ShopPage } from "@/pages/ShopPage";
import { ProductPage } from "@/pages/ProductPage";
import { CartPage, CheckoutPage } from "@/pages/CartPage";
import { EditorialPage } from "@/pages/EditorialPage";
import { ContentPage } from "@/pages/ContentPages";
import { AccountPage } from "@/pages/AccountPage";
import { AdminPage } from "@/admin/AdminPage";
import { BootstrapPage } from "@/pages/BootstrapPage";

/** Set the document title; color mode is managed by ThemeProvider. */
function useTheme() {
  useEffect(() => {
    document.title = `${dataProvider.getSiteSettings().name} | ${dataProvider.getSiteSettings().tagline}`;
  }, []);
}

function Routes() {
  const { path } = useRoute();
  if (path === "/admin/setup") return <BootstrapPage />;
  if (path === "/admin" || path.startsWith("/admin/")) return <AdminPage />;
  if (path === "/") return <HomePage />;
  if (path.startsWith("/product/")) return <ProductPage />;
  if (path === "/cart") return <CartPage />;
  if (path === "/account") return <AccountPage />;
  if (path === "/checkout") return <CheckoutPage />;
  if (path === "/products" || path === "/shop" || path.startsWith("/category/")) return <ShopPage />;
  if (["/gaming-pcs", "/workstations"].includes(path)) return <EditorialPage />;
  return <ContentPage />;
}

function CatalogBootstrap() {
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    let active=true;
    Promise.all([
      fetch("/api/v1/categories",{headers:{Accept:"application/json"}}),
      fetch("/api/v1/products?per_page=60",{headers:{Accept:"application/json"}}),
      fetch("/api/v1/storefront",{headers:{Accept:"application/json"}}),
    ]).then(async([categoryResponse,productResponse,storefrontResponse])=>{
      if(!categoryResponse.ok||!productResponse.ok||!storefrontResponse.ok)throw new Error("دریافت اطلاعات فروشگاه از سرور ناموفق بود.");
      const categoryRows=await categoryResponse.json() as any[];
      const productPayload=await productResponse.json() as {data:any[]};
      const storefront=await storefrontResponse.json() as {settings:Array<{key:string;value:any}>;shipping_methods:any[];pages:any[];banners:any[]};
      const homepage=storefront.settings?.find(setting=>setting.key==="homepage_sections")?.value;
      setRemoteHomepageSections(Array.isArray(homepage)?homepage:[]);
      setRemoteStorefront(Object.fromEntries((storefront.settings||[]).map(setting=>[setting.key,setting.value])),storefront.shipping_methods||[],storefront.banners||[]);
      setRemoteContentPages(storefront.pages||[]);
      const nextCategories:Category[]=categoryRows.map(row=>({id:String(row.slug),slug:String(row.slug),title:String(row.name),subtitle:row.description||undefined,image:row.image_path||"",icon:row.icon||undefined,href:"/category/"+row.slug}));
      const nextProducts:Product[]=(productPayload.data||[]).map(row=>{
        const categorySlug=String(row.category?.slug||row.category_slug||row.category_id);
        const images=Array.isArray(row.images)?row.images:[];
        const primary=images.find((image:any)=>image.is_primary)||images[0];
        const compare=Number(row.compare_at_price_toman||0),price=Number(row.price_toman||0);
        return {
          id:String(row.id),slug:String(row.slug),name:String(row.name),brand:String(row.brand?.name||row.brand_name||""),
          model:String(row.model||row.sku||""),category:categorySlug,image:String(primary?.path||""),
          gallery:images.map((image:any)=>String(image.path)),price,
          discountPercent:compare>price&&compare>0?Math.round((compare-price)*100/compare):0,
          availability:Number(row.stock_quantity||0)>0?"in-stock":"out-of-stock",
          tags:row.is_featured?["featured"]:[],specs:[],contentMode:"verified",
          variants:(row.variants||[]).map((variant:any)=>({id:String(variant.id),label:String(variant.name),kind:"edition",priceDelta:Number(variant.price_delta_toman||0),availability:"in-stock",sku:variant.sku})),
          warranties:(row.warranties||[]).map((warranty:any)=>({id:String(warranty.code),label:String(warranty.label),months:Number(warranty.months||0),priceDelta:Number(warranty.price_delta_toman||0)}))
        } as Product;
      });
      if(active)setRemoteCatalog(nextProducts,nextCategories);
    }).catch(()=>{
      if(active){setRemoteCatalog([],[]);setRemoteHomepageSections([]);setRemoteStorefront({},[]);setRemoteContentPages([]);}
    }).finally(()=>{if(active)setReady(true);});
    return()=>{active=false;};
  },[]);
  if(!ready)return <div dir="rtl" className="grid min-h-[50vh] place-items-center text-sm text-muted">در حال دریافت اطلاعات فروشگاه…</div>;
  return <RoutesWithShell/>;
}

function RoutesWithShell() {
  const { path } = useRoute();
  if (path === "/admin" || path.startsWith("/admin/")) return <Routes />;
  return <div className="min-h-screen bg-bg font-sans text-text"><Header /><main><Routes /></main><Footer /><Panels /></div>;
}

export default function App() {
  useTheme();
  return (
    <RouterProvider>
      <AuthProvider>
      <StoreProvider>
        <CatalogBootstrap />
      </StoreProvider>
      </AuthProvider>
    </RouterProvider>
  );
}
