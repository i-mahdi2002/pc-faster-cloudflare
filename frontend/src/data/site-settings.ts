import type { SiteSettings } from "./types";

/** Store identity and theme defaults. Contact/payment values are loaded from the live storefront settings. */
export const siteSettings: SiteSettings = {
  name: "PC FASTER",
  domain: "",
  tagline: "",
  logo: "logo/logo.svg",
  announcement: "",
  // Admin-ready content: title, copy, image, destination and visibility will be editable in the separate admin panel.
  promoBanner: { enabled: false, title: "", description: "", href: "", actionLabel: "" },
  contact: {
    phones: [],
    whatsapp: "",
    email: "",
    address: "",
    hours: "",
  },
  social: [],
  theme: {
    bg: "#0D0B13", bg2: "#15111D", surface: "#1C1726", accent: "#8651F5", accent2: "#B17AFF",
    highlight: "#D8C0FF", text: "#F7F4FC", muted: "#AAA2B6", line: "#342B43",
  },
  currency: "تومان",
};
