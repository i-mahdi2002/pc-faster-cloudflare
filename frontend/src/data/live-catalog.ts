
import type { Category, Product } from "./types";
import { categories } from "./categories";
import { products } from "./products";
import { apiRequest } from "@/lib/api/client";

type ApiCategory = {
  slug: string;
  name: string;
  description?: string | null;
  image_path?: string | null;
  icon?: string | null;
  children?: ApiCategory[];
};

type ApiProduct = {
  id: number;
  slug: string;
  name: string;
  model?: string | null;
  short_description?: string | null;
  price_toman: number;
  compare_at_price_toman?: number | null;
  is_featured?: boolean;
  is_demo?: boolean;
  contentMode?: "demo" | "verified";
  stock_quantity?: number;
  category?: { slug?: string; name?: string } | null;
  brand?: { name?: string } | null;
  brand_name?: string | null;
  category_slug?: string | null;
  images?: Array<{ path: string; is_primary?: boolean; alt?: string | null }>;
  variants?: Array<{ id: number; name: string; sku: string; price_delta_toman: number; is_active: boolean }>;
  warranties?: Array<{ code: string; label: string; months: number; price_delta_toman: number }>;
};

type ProductPage = { data: ApiProduct[] };

let catalogApiConnected = false;
export const isCatalogApiConnected = () => catalogApiConnected;

function flatten(tree: ApiCategory[], result: ApiCategory[] = []): ApiCategory[] {
  for (const item of tree) {
    result.push(item);
    if (item.children?.length) flatten(item.children, result);
  }
  return result;
}

/**
 * Hydrates the existing synchronous data provider from the public Worker API.
 * Local editorial details are merged by slug, preserving galleries, specifications,
 * variants, and visual content that have not yet been moved into the database.
 */
export async function hydrateCatalogFromApi(): Promise<boolean> {
  try {
    const [page, tree] = await Promise.all([
      apiRequest<ProductPage>("/products?page=1&per_page=100"),
      apiRequest<ApiCategory[]>("/categories"),
    ]);
    if (!Array.isArray(page.data) || !Array.isArray(tree)) return false;

    const categoryRows = flatten(tree).map((item): Category => {
      const local = categories.find(c => c.slug === item.slug || c.id === item.slug);
      return {
        id: item.slug,
        slug: item.slug,
        title: item.name,
        subtitle: item.description || local?.subtitle,
        image: item.image_path || local?.image || "",
        icon: item.icon || local?.icon,
        href: "/category/" + item.slug,
      };
    });
    if (categoryRows.length) categories.splice(0, categories.length, ...categoryRows);

    const productRows: Product[] = page.data.map(record => {
      const id = String(record.slug || record.id);
      const local = products.find(p => p.id === id || p.slug === id);
      const currentPrice = Number(record.price_toman || 0);
      const comparePrice = Number(record.compare_at_price_toman || 0);
      const hasDiscount = comparePrice > currentPrice;
      const imageRows = Array.isArray(record.images) ? record.images : [];
      const image = imageRows.find(row => row.is_primary)?.path || imageRows[0]?.path || local?.image || "";
      const stock = Number(record.stock_quantity || 0);
      const availability = stock <= 0
        ? (local?.availability === "preorder" ? "preorder" : "out-of-stock")
        : stock <= 2 ? "low-stock" : "in-stock";
      const serverVariants = (record.variants || []).map(v => ({
        id: String(v.id),
        label: v.name,
        kind: "edition" as const,
        priceDelta: Number(v.price_delta_toman || 0),
        availability: v.is_active ? "in-stock" as const : "out-of-stock" as const,
        sku: v.sku,
      }));
      const serverWarranties = (record.warranties || []).map(w => ({
        id: w.code,
        label: w.label,
        months: Number(w.months || 0),
        priceDelta: Number(w.price_delta_toman || 0),
      }));
      return {
        ...(local || {} as Product),
        id,
        slug: record.slug || id,
        name: record.name,
        brand: record.brand?.name || record.brand_name || local?.brand || "",
        model: record.model || "",
        category: record.category?.slug || record.category_slug || local?.category || "",
        image,
        gallery: local?.gallery?.length ? local.gallery : imageRows.map(row => row.path).filter(Boolean),
        price: hasDiscount ? comparePrice : currentPrice,
        discountPercent: hasDiscount ? Math.round((comparePrice - currentPrice) / comparePrice * 100) : undefined,
        availability,
        tags: local?.tags?.length ? local.tags : (record.is_featured ? ["featured"] : []),
        specs: local?.specs || [],
        summary: local?.summary || record.short_description || undefined,
        variants: serverVariants.length ? serverVariants : (record.is_demo ? local?.variants || [] : []),
        warranties: serverWarranties.length ? serverWarranties : (record.is_demo ? local?.warranties || [] : []),
        reviews: local?.reviews || [],
        questions: local?.questions || [],
        contentMode: record.contentMode || (record.is_demo ? "demo" : "verified"),
      };
    });
    products.splice(0, products.length, ...productRows);
    catalogApiConnected = true;
    return true;
  } catch {
    // An API outage leaves the existing local catalog usable; it never breaks the storefront.
    catalogApiConnected = false;
    return false;
  }
}
