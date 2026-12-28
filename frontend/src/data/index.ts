/**
 * Central data provider — the ONLY module UI code should import data from.
 * Today: synchronous mock data. Later: swap implementations for `fetch('/api/...')` calls to the PHP backend
 * (keep the function names/return shapes; make them async + wrap in a React data hook/provider if needed).
 */
import { siteSettings } from "./site-settings";

import { queryProducts } from "./products";

import type { Category, ProductQuery, Product, HomepageSection, NavItem, Service, GalleryItem, FooterData } from "./types";

let liveCategories: Category[] = [];
let liveProducts: Product[] = [];
let liveHomepageSections: HomepageSection[] = [];
let liveContentPages: any[] = [];
export function setRemoteContentPages(pages: any[]) { liveContentPages = pages; }
let liveStorefrontSettings: Record<string, any> = {};
let liveShippingMethods: Array<any> = [];
let liveBanners: any[] = [];
export function setRemoteStorefront(settings: Record<string, any>, shippingMethods: Array<any>, banners: any[] = []) { liveStorefrontSettings = settings; liveShippingMethods = shippingMethods; liveBanners = banners; }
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
  getBanners: () => liveBanners.filter(banner=>banner.is_active===1||banner.is_active===true),
  getNavigation: (): NavItem[] => [
    {id:"home",label:"خانه",href:"/"},
    {id:"shop",label:"فروشگاه",href:"/products",children:liveCategories.map(category=>({label:category.title,href:"/category/"+category.slug})),columns:[{title:"دسته‌بندی‌ها",href:"/products",links:liveCategories.map(category=>({label:category.title,href:"/category/"+category.slug}))}]},
    {id:"account",label:"حساب کاربری",href:"/account"},
  ],
  getMobileQuickNav: () => [],
  getFooter: (): FooterData => ({about:liveStorefrontSettings.store_profile?.tagline||"فروشگاه قطعات و تجهیزات کامپیوتر PC FASTER",columns:[{title:"دسته‌بندی‌ها",links:liveCategories.map(category=>({label:category.title,href:"/category/"+category.slug}))},{title:"حساب کاربری",links:[{label:"ورود و ثبت‌نام",href:"/account"},{label:"پیگیری سفارش",href:"/account"},{label:"سبد خرید",href:"/cart"}]}],badges:[],legal:[],copyright:"© PC FASTER"}),
  getCategories: () => liveCategories,
  getCategory: (id: string): Category | undefined => liveCategories.find((c) => c.id === id || c.slug === id),
  getCategoryGroups: () => [],
  getHomepageSections: () => [...liveHomepageSections].filter((s) => s.visible).sort((a, b) => a.order - b.order),
  getContentPages: () => liveContentPages.filter(page=>page.status==="published"),
  getProducts: (q?: ProductQuery) => queryProducts(q, liveProducts),
  getAllProducts: () => liveProducts,
  getProduct: (idOrSlug: string): Product | undefined => liveProducts.find((p) => p.id === idOrSlug || p.slug === idOrSlug),
  getRelated: (p: Product, limit = 8) => liveProducts.filter((x) => x.category === p.category && x.id !== p.id).slice(0, limit),
  searchProducts: (term: string, limit = 6) => {
    const t = term.trim().toLowerCase();
    if (!t) return [];
    return liveProducts.filter((p) => `${p.name} ${p.brand} ${p.model}`.toLowerCase().includes(t)).slice(0, limit);
  },
  getServices: (_ids?: string[]) => [] as Service[],
  getGallery: (_ids?: string[]) => [] as GalleryItem[],
};
export type DataProvider = typeof dataProvider;
