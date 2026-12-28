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
  const { path } = useRoute();
  const isAdminRoute = path === "/admin" || path.startsWith("/admin/");
  const [status, setStatus] = useState<"loading" | "error" | "ready">("loading");
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Admin and first-owner setup must never depend on public storefront catalog availability.
    if (isAdminRoute) {
      setStatus("ready");
      setLoadError("");
      return;
    }

    let active = true;
    const controller = new AbortController();
    // Never leave the whole storefront behind an endless loading screen.
    const timeout = window.setTimeout(() => controller.abort(), 12000);

    setStatus("loading");
    setLoadError("");

    const loadCatalog = async () => {
      try {
        const requestOptions: RequestInit = {
          headers: { Accept: "application/json" },
          signal: controller.signal,
          cache: "no-store",
        };
        const [categoryResponse, productResponse, storefrontResponse] = await Promise.all([
          fetch("/api/v1/categories", requestOptions),
          fetch("/api/v1/products?per_page=60", requestOptions),
          fetch("/api/v1/storefront", requestOptions),
        ]);

        if (!categoryResponse.ok || !productResponse.ok || !storefrontResponse.ok) {
          const failed = [
            !categoryResponse.ok ? `دسته‌بندی‌ها (${categoryResponse.status})` : "",
            !productResponse.ok ? `محصولات (${productResponse.status})` : "",
            !storefrontResponse.ok ? `تنظیمات فروشگاه (${storefrontResponse.status})` : "",
          ].filter(Boolean).join("، ");
          throw new Error(`دریافت اطلاعات از سرور ناموفق بود: ${failed}`);
        }

        const [categoryRows, productPayload, storefront] = await Promise.all([
          categoryResponse.json() as Promise<any[]>,
          productResponse.json() as Promise<{ data?: any[] }>,
          storefrontResponse.json() as Promise<{
            settings?: Array<{ key: string; value: any }>;
            shipping_methods?: any[];
            pages?: any[];
            banners?: any[];
          }>,
        ]);

        if (!Array.isArray(categoryRows) || !Array.isArray(productPayload?.data)) {
          throw new Error("ساختار اطلاعات دسته‌بندی یا محصولات از سرور معتبر نیست.");
        }

        const homepage = storefront.settings?.find((setting) => setting.key === "homepage_sections")?.value;
        const settings = Object.fromEntries((storefront.settings || []).map((setting) => [setting.key, setting.value]));
        const nextCategories: Category[] = categoryRows.map((row) => ({
          id: String(row.slug),
          slug: String(row.slug),
          title: String(row.name),
          subtitle: row.description || undefined,
          image: row.image_path || "",
          icon: row.icon || undefined,
          href: "/category/" + row.slug,
        }));
        const nextProducts: Product[] = productPayload.data.map((row) => {
          const categorySlug = String(row.category?.slug || row.category_slug || row.category_id);
          const images = Array.isArray(row.images) ? row.images : [];
          const primary = images.find((image: any) => image.is_primary) || images[0];
          const compare = Number(row.compare_at_price_toman || 0);
          const price = Number(row.price_toman || 0);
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
            discountPercent: compare > price && compare > 0 ? Math.round((compare - price) * 100 / compare) : 0,
            availability: Number(row.stock_quantity || 0) > 0 ? "in-stock" : "out-of-stock",
            tags: row.is_featured ? ["featured"] : [],
            specs: [],
            contentMode: "verified",
            variants: (row.variants || []).map((variant: any) => ({
              id: String(variant.id),
              label: String(variant.name),
              kind: "edition",
              priceDelta: Number(variant.price_delta_toman || 0),
              availability: "in-stock",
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

        if (!active) return;
        setRemoteHomepageSections(Array.isArray(homepage) ? homepage : []);
        setRemoteStorefront(settings, storefront.shipping_methods || [], storefront.banners || []);
        setRemoteContentPages(storefront.pages || []);
        setRemoteCatalog(nextProducts, nextCategories);
        setStatus("ready");
      } catch (error) {
        if (!active) return;
        setRemoteCatalog([], []);
        setRemoteHomepageSections([]);
        setRemoteStorefront({}, []);
        setRemoteContentPages([]);
        setLoadError(
          error instanceof Error && error.name === "AbortError"
            ? "پاسخ سرور بیش از ۱۲ ثانیه طول کشید. اتصال API یا دیتابیس را بررسی کنید."
            : error instanceof Error
              ? error.message
              : "ارتباط با سرور فروشگاه برقرار نشد."
        );
        setStatus("error");
      } finally {
        window.clearTimeout(timeout);
      }
    };

    void loadCatalog();
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt, isAdminRoute]);

  if (isAdminRoute) return <RoutesWithShell />;

  if (status === "loading") {
    return <div dir="rtl" className="grid min-h-[50vh] place-items-center text-sm text-muted">در حال دریافت اطلاعات به‌روز فروشگاه…</div>;
  }

  if (status === "error") {
    return (
      <div dir="rtl" className="mx-auto grid min-h-[50vh] max-w-xl place-items-center px-5 py-12 text-center">
        <div className="w-full rounded-2xl border border-line bg-surface p-6 shadow-sm">
          <h1 className="text-lg font-bold text-text">ارتباط با فروشگاه برقرار نشد</h1>
          <p role="alert" className="mt-3 text-sm leading-7 text-muted">{loadError}</p>
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-6 text-sm font-semibold text-white transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            تلاش مجدد
          </button>
        </div>
      </div>
    );
  }

  return <RoutesWithShell />;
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
