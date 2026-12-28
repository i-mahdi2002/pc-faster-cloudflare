/**
 * Central storefront data provider.
 * CatalogBootstrap hydrates these collections from the Cloudflare Worker API.
 * Public UI reads only the server-hydrated data; there is no local demo-catalog fallback.
 */
import { siteSettings } from "./site-settings";
import { navigation, mobileQuickNav } from "./navigation";
import { categoryGroups } from "./categories";
import { footer } from "./footer";
import { services } from "./services";
import { gallery } from "./gallery";
import { queryProducts } from "./products";

import type { Category, ProductQuery, Product, HomepageSection, NavItem, FooterData } from "./types";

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
  getSiteSettings: () => {
    const profile = liveStorefrontSettings.store_profile || {};
    return {
      ...siteSettings,
      name: profile.store_name || siteSettings.name,
      tagline: profile.tagline || siteSettings.tagline,
      contact: {
        ...siteSettings.contact,
        phones: profile.support_phone ? [profile.support_phone] : siteSettings.contact.phones,
        whatsapp: profile.whatsapp || siteSettings.contact.whatsapp,
        email: profile.support_email || siteSettings.contact.email,
        address: profile.address || siteSettings.contact.address,
        hours: profile.hours || siteSettings.contact.hours,
      },
      social: Array.isArray(profile.social) ? profile.social : siteSettings.social,
      theme: { ...siteSettings.theme, ...(profile.theme || {}) },
    };
  },
  getStorefrontSettings: () => liveStorefrontSettings,
  getShippingMethods: () => liveShippingMethods,
  getBanners: () => liveBanners.map((banner: any) => ({
    ...banner,
    image: banner.image ?? banner.image_path ?? "",
    actionLabel: banner.actionLabel ?? banner.action_label ?? "",
    enabled: banner.enabled ?? banner.is_active ?? true,
  })).filter((banner: any) => banner.enabled === 1 || banner.enabled === true),
  getNavigation: (): NavItem[] => navigation,
  getMobileQuickNav: () => mobileQuickNav,
  getFooter: (): FooterData => ({ ...footer, about: liveStorefrontSettings.store_profile?.tagline || footer.about }),
  getCategories: () => liveCategories,
  getCategory: (id: string): Category | undefined => liveCategories.find((c) => c.id === id || c.slug === id),
  getCategoryGroups: () => categoryGroups,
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
  getServices: (ids?: string[]) => ids?.length ? services.filter((service) => ids.includes(service.id)) : services,
  getGallery: (ids?: string[]) => ids?.length ? gallery.filter((item) => ids.includes(item.id)) : gallery,
};
export type DataProvider = typeof dataProvider;
