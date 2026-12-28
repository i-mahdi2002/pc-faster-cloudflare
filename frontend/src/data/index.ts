/**
 * Central data provider — the ONLY module UI code should import data from.
 * Today: synchronous mock data. Later: swap implementations for `fetch('/api/...')` calls to the PHP backend
 * (keep the function names/return shapes; make them async + wrap in a React data hook/provider if needed).
 */
import { siteSettings } from "./site-settings";
import { navigation, mobileQuickNav } from "./navigation";
import { categoryGroups } from "./categories";
import { queryProducts } from "./products";
import { services } from "./services";
import { gallery } from "./gallery";
import { footer } from "./footer";

import type { Category, ProductQuery, Product, HomepageSection } from "./types";

let liveCategories: Category[] = [];
let liveProducts: Product[] = [];
let liveHomepageSections: HomepageSection[] = [];
let liveStorefrontSettings: Record<string, any> = {};
let liveShippingMethods: Array<any> = [];
export function setRemoteStorefront(settings: Record<string, any>, shippingMethods: Array<any>) { liveStorefrontSettings = settings; liveShippingMethods = shippingMethods; }
export function setRemoteHomepageSections(sections: HomepageSection[]) { liveHomepageSections = sections; }
export function setRemoteCatalog(nextProducts: Product[], nextCategories: Category[]) {
  liveProducts = nextProducts;
  liveCategories = nextCategories;
}

export * from "./types";

export const dataProvider = {
  getSiteSettings: () => ({ ...siteSettings, ...(liveStorefrontSettings.store_profile || {}) }),
  getStorefrontSettings: () => liveStorefrontSettings,
  getShippingMethods: () => liveShippingMethods,
  getNavigation: () => navigation,
  getMobileQuickNav: () => mobileQuickNav,
  getFooter: () => footer,
  getCategories: () => liveCategories,
  getCategory: (id: string): Category | undefined => liveCategories.find((c) => c.id === id || c.slug === id),
  getCategoryGroups: () => categoryGroups,
  getHomepageSections: () => [...liveHomepageSections].filter((s) => s.visible).sort((a, b) => a.order - b.order),
  getProducts: (q?: ProductQuery) => queryProducts(q, liveProducts),
  getAllProducts: () => liveProducts,
  getProduct: (idOrSlug: string): Product | undefined => liveProducts.find((p) => p.id === idOrSlug || p.slug === idOrSlug),
  getRelated: (p: Product, limit = 8) => liveProducts.filter((x) => x.category === p.category && x.id !== p.id).slice(0, limit),
  searchProducts: (term: string, limit = 6) => {
    const t = term.trim().toLowerCase();
    if (!t) return [];
    return liveProducts.filter((p) => `${p.name} ${p.brand} ${p.model}`.toLowerCase().includes(t)).slice(0, limit);
  },
  getServices: (ids?: string[]) => (ids ? ids.map((i) => services.find((s) => s.id === i)).filter(Boolean) : services) as typeof services,
  getGallery: (ids?: string[]) => (ids ? ids.map((i) => gallery.find((g) => g.id === i)).filter(Boolean) : gallery) as typeof gallery,
};
export type DataProvider = typeof dataProvider;
