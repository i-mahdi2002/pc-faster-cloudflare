import { lazy, Suspense, useEffect, useState } from "react";
import { dataProvider, setRemoteCatalog, setRemoteHomepageSections, setRemoteStorefront, setRemoteContentPages } from "@/data";
import type { Category, Product } from "@/data/types";
import { RouterProvider, useRoute } from "@/lib/router";
import { StoreProvider } from "@/lib/store";
import { AuthProvider } from "@/lib/auth";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { Panels } from "@/components/layout/Panels";
import { HomePage } from "@/pages/HomePage";

// Keep the first view small. Secondary routes are downloaded only when opened;
// large editors and account/checkout screens should not block the public homepage.
const ShopPage = lazy(() => import("@/pages/ShopPage").then(module => ({ default: module.ShopPage })));
const ProductPage = lazy(() => import("@/pages/ProductPage").then(module => ({ default: module.ProductPage })));
const CartPage = lazy(() => import("@/pages/CartPage").then(module => ({ default: module.CartPage })));
const CheckoutPage = lazy(() => import("@/pages/CartPage").then(module => ({ default: module.CheckoutPage })));
const AccountPage = lazy(() => import("@/pages/AccountPage").then(module => ({ default: module.AccountPage })));
const EditorialPage = lazy(() => import("@/pages/EditorialPage").then(module => ({ default: module.EditorialPage })));
const ContentPage = lazy(() => import("@/pages/ContentPages").then(module => ({ default: module.ContentPage })));
const AdminPage = lazy(() => import("@/admin/AdminPage").then(module => ({ default: module.AdminPage })));
const BootstrapPage = lazy(() => import("@/pages/BootstrapPage").then(module => ({ default: module.BootstrapPage })));

function RoutePending() {
  return <div dir="rtl" className="grid min-h-[50vh] place-items-center px-5 text-sm text-muted" role="status">در حال آماده‌سازی این بخش…</div>;
}

/** Set the document title; color mode is managed by ThemeProvider. */
function useTheme() {
  useEffect(() => {
    document.title = `${dataProvider.getSiteSettings().name} | ${dataProvider.getSiteSettings().tagline}`;
  }, []);
}

function Routes() {
  const { path } = useRoute();
  if (path === "/admin/setup") return <Suspense fallback={<RoutePending />}><BootstrapPage /></Suspense>;
  if (path === "/admin" || path.startsWith("/admin/")) return <Suspense fallback={<RoutePending />}><AdminPage /></Suspense>;
  if (path === "/") return <HomePage />;
  if (path.startsWith("/product/")) return <Suspense fallback={<RoutePending />}><ProductPage /></Suspense>;
  if (path === "/cart") return <Suspense fallback={<RoutePending />}><CartPage /></Suspense>;
  if (path === "/account" || path === "/login") return <Suspense fallback={<RoutePending />}><AccountPage /></Suspense>;
  if (path === "/checkout") return <Suspense fallback={<RoutePending />}><CheckoutPage /></Suspense>;
  if (path === "/products" || path === "/shop" || path.startsWith("/category/")) return <Suspense fallback={<RoutePending />}><ShopPage /></Suspense>;
  if (["/gaming-pcs", "/workstations"].includes(path)) return <Suspense fallback={<RoutePending />}><EditorialPage /></Suspense>;
  return <Suspense fallback={<RoutePending />}><ContentPage /></Suspense>;
}

function CatalogBootstrap() {
  const { path } = useRoute();
  const isAdminRoute = path === "/admin" || path.startsWith("/admin/");
  const [status, setStatus] = useState<"loading" | "error" | "ready">("loading");
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [, setStorefrontRevision] = useState(0);

  useEffect(() => {
    // Admin and first-owner setup must never depend on public storefront catalog availability.
    if (isAdminRoute) {
      setStatus("ready");
      setLoadError("");
      return;
    }

    let active = true;
    setStatus("loading");
    setLoadError("");

    // Each public endpoint gets its own timeout. A slow settings/banner query
    // must not discard categories and products that have already loaded.
    const requestJson = async <T,>(url: string): Promise<T> => {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(url, {
          headers: { Accept: "application/json" },
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error(`${url} (HTTP ${response.status})`);
        return await response.json() as T;
      } catch (error) {
        // Report the timed-out endpoint instead of the opaque browser AbortError text.
        if (controller.signal.aborted) {
          throw new Error(`مهلت دریافت اطلاعات از ${url} پس از ۱۵ ثانیه تمام شد.`);
        }
        throw error;
      } finally {
        window.clearTimeout(timeout);
      }
    };

    const loadCatalog = async () => {
      // Keep the store profile request independent from the critical catalog.
      // A slow banners/settings endpoint must never hold categories and products
      // behind the same Promise.allSettled barrier.
      const storefrontTask = requestJson<{
        settings?: Array<{ key: string; value: any }>;
        shipping_methods?: any[];
        pages?: any[];
        banners?: any[];
      }>("/api/v1/storefront").then(
        value => ({ ok: true as const, value }),
        error => ({ ok: false as const, error }),
      );

      const loadAllProducts = async () => {
        const firstPage = await requestJson<{ data?: any[]; last_page?: number }>("/api/v1/products?per_page=60&page=1");
        if (!Array.isArray(firstPage.data)) throw new Error("پاسخ فهرست محصولات ساختار معتبر ندارد.");
        const lastPage = Math.max(1, Number(firstPage.last_page) || 1);
        if (lastPage > 100) throw new Error("تعداد صفحات محصولات از حد بارگذاری یک‌جای فروشگاه بیشتر است؛ صفحه‌بندی کاتالوگ باید فعال شود.");
        if (lastPage === 1) return firstPage;
        const remainingPages = await Promise.all(
          Array.from({ length: lastPage - 1 }, (_, index) =>
            requestJson<{ data?: any[] }>("/api/v1/products?per_page=60&page=" + (index + 2))
          )
        );
        return { ...firstPage, data: [...firstPage.data, ...remainingPages.flatMap(page => Array.isArray(page.data) ? page.data : [])] };
      };

      const [categoryResult, productResult] = await Promise.allSettled([
        requestJson<any[]>("/api/v1/categories"),
        loadAllProducts(),
      ]);

      if (!active) return;

      const categoryRows = categoryResult.status === "fulfilled" && Array.isArray(categoryResult.value)
        ? categoryResult.value : null;
      const productPayload = productResult.status === "fulfilled" && Array.isArray(productResult.value?.data)
        ? productResult.value : null;

      // Hydrate the catalog as soon as its own endpoints succeed; do not wait
      // for unrelated store-profile, page, shipping or banner settings.
      if (categoryRows || productPayload) {
        const nextCategories: Category[] = (categoryRows || []).map((row) => ({
          id: String(row.slug),
          slug: String(row.slug),
          title: String(row.name),
          subtitle: row.description || undefined,
          image: row.image_path || "",
          icon: row.icon || undefined,
          href: "/category/" + row.slug,
        }));
        const nextProducts: Product[] = (productPayload?.data || []).map((row) => {
          const categorySlug = String(row.category?.slug || row.category_slug || row.category_id);
          const images = Array.isArray(row.images) ? row.images : [];
          const primary = images.find((image: any) => image.is_primary) || images[0];
          const compare = Number(row.compare_at_price_toman || 0);
          const salePrice = Number(row.price_toman || 0);
          const hasDiscount = compare > salePrice;
          const price = hasDiscount ? compare : salePrice;
          return {
            id: String(row.id),
            slug: String(row.slug),
            name: String(row.name),
            brand: String(row.brand?.name || row.brand_name || ""),
            model: String(row.model || row.sku || ""),
            category: categorySlug,
            image: String(primary?.path || ""),
            gallery: images.map((image: any) => String(image.path)),
            price,
            salePrice: hasDiscount ? salePrice : undefined,
            discountPercent: hasDiscount && compare > 0 ? Math.round((compare - salePrice) * 100 / compare) : 0,
            availability: Number(row.stock_quantity || 0) > 0 ? "in-stock" : "out-of-stock",
            tags: row.is_featured ? ["featured"] : [],
            specs: Array.isArray(row.specs) ? row.specs.map((spec: any) => ({ label: String(spec.label || ""), value: String(spec.value || "") })) : [],
            summary: String(row.short_description || row.description || ""),
            contentMode: row.contentMode === "demo" ? "demo" : "verified",
            variants: (row.variants || []).map((variant: any) => ({
              id: String(variant.id),
              label: String(variant.name),
              kind: "edition",
              priceDelta: Number(variant.price_delta_toman || 0),
              availability: Number(variant.stock_quantity || 0) > 0 ? "in-stock" : "out-of-stock",
              sku: variant.sku,
            })),
            warranties: (row.warranties || []).map((warranty: any) => ({
              id: String(warranty.code),
              label: String(warranty.label),
              months: Number(warranty.months || 0),
              priceDelta: Number(warranty.price_delta_toman || 0),
            })),
          } as Product;
        });
        setRemoteCatalog(nextProducts, nextCategories);
      }

      const catalogErrors = [
        categoryRows === null
          ? "دریافت دسته‌بندی‌ها ناموفق بود: " + (categoryResult.status === "rejected" ? String(categoryResult.reason?.message || categoryResult.reason) : "پاسخ سرور معتبر نیست")
          : "",
        productPayload === null
          ? "دریافت محصولات ناموفق بود: " + (productResult.status === "rejected" ? String(productResult.reason?.message || productResult.reason) : "پاسخ سرور معتبر نیست")
          : "",
      ].filter(Boolean);

      if (catalogErrors.length) {
        setLoadError(catalogErrors.join("؛ "));
        setStatus("error");
      } else {
        // Catalog readiness is independent of optional storefront settings.
        setLoadError("");
        setStatus("ready");
      }

      if (categoryRows === null && productPayload === null) return;

      const storefrontResult = await storefrontTask;
      if (!active) return;
      if (!storefrontResult.ok) {
        setLoadError("اطلاعات تنظیمات، بنرها و محتوای فروشگاه دریافت نشد: " + String(storefrontResult.error?.message || storefrontResult.error));
        setStatus("error");
        return;
      }
      const storefront = storefrontResult.value;
      const homepage = storefront.settings?.find((setting) => setting.key === "homepage_sections")?.value;
      const settings = Object.fromEntries((storefront.settings || []).map((setting) => [setting.key, setting.value]));
      setRemoteHomepageSections(Array.isArray(homepage) ? homepage : []);
      setRemoteStorefront(settings, storefront.shipping_methods || [], storefront.banners || []);
      setRemoteContentPages(storefront.pages || []);
      setStorefrontRevision(value => value + 1);
    };

    void loadCatalog().catch((error) => {
      if (!active) return;
      setLoadError(error instanceof Error ? error.message : "ارتباط با سرور فروشگاه برقرار نشد.");
      setStatus("error");
    });

    return () => { active = false; };
  }, [attempt, isAdminRoute]);

  if (isAdminRoute) return <RoutesWithShell />;

  return (
    <>
      <RoutesWithShell />
      {status === "loading" && (
        <div role="status" className="fixed bottom-3 right-3 z-[120] rounded-xl border border-line bg-surface/95 px-4 py-2 text-xs text-muted shadow-lg backdrop-blur">
          در حال همگام‌سازی اطلاعات فروشگاه…
        </div>
      )}
      {status === "error" && (
        <div role="alert" className="fixed bottom-3 right-3 z-[120] flex max-w-[min(92vw,32rem)] items-center gap-3 rounded-xl border border-rose-300 bg-white px-4 py-3 text-xs text-rose-700 shadow-lg">
          <span>{loadError}</span>
          <button type="button" className="shrink-0 rounded-lg bg-rose-600 px-3 py-2 font-bold text-white" onClick={() => setAttempt(value => value + 1)}>
            تلاش مجدد
          </button>
        </div>
      )}
    </>
  );
}

function RoutesWithShell() {
  const { path } = useRoute();
  if (path === "/admin" || path.startsWith("/admin/")) return <Routes />;
  return <div className="min-h-screen bg-bg font-sans text-text"><Header /><main><Routes /></main><Footer /><Panels /></div>;
}

function RouteProviders() {
  const { path } = useRoute();
  const isAdminRoute = path === "/admin" || path.startsWith("/admin/");

  // Admin routes use their own administrator session and must not wait for
  // customer authentication, wishlist synchronization, cart or account APIs.
  if (isAdminRoute) return <CatalogBootstrap />;

  return (
    <AuthProvider>
      <StoreProvider>
        <CatalogBootstrap />
      </StoreProvider>
    </AuthProvider>
  );
}

export default function App() {
  useTheme();
  return (
    <RouterProvider>
      <RouteProviders />
    </RouterProvider>
  );
}
