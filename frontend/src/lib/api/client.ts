const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");
const API_ORIGIN = API_BASE.replace(/\/api\/v\d+\/?$/, "");
const CSRF_URL = import.meta.env.VITE_SANCTUM_CSRF_URL || `${API_ORIGIN}/sanctum/csrf-cookie`;
let csrfReady = false;
let csrfRequest: Promise<void> | null = null;

export class ApiError extends Error {
  status: number;
  errors?: Record<string, string[]>;
  constructor(message: string, status: number, errors?: Record<string, string[]>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.errors = errors;
  }
}

async function ensureCsrf(force = false): Promise<void> {
  if (force) csrfReady = false;
  if (csrfReady && !force) return;
  if (csrfRequest && !force) return csrfRequest;
  csrfRequest = (async () => {
    const response = await fetch(CSRF_URL, { credentials: "include", headers: { Accept: "application/json" } });
    if (!response.ok) throw new ApiError("دریافت کوکی امنیتی از سرور ناموفق بود.", response.status);
    csrfReady = true;
  })();
  try { await csrfRequest; }
  finally { csrfRequest = null; }
}

function xsrfToken(): string | undefined {
  const item = document.cookie.split("; ").find(row => row.startsWith("XSRF-TOKEN="));
  if (!item) return undefined;
  try { return decodeURIComponent(item.slice("XSRF-TOKEN=".length)); }
  catch { return undefined; }
}

async function send(path: string, method: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const token = xsrfToken();
  if (token) headers.set("X-XSRF-TOKEN", token);
  return fetch(`${API_BASE}${path.startsWith("/") ? path : `/${path}`}`, {
    ...init, method, headers, credentials: "include",
  });
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method || "GET").toUpperCase();
  const unsafe = !["GET", "HEAD", "OPTIONS"].includes(method);
  if (unsafe) await ensureCsrf();
  let response = await send(path, method, init);
  if (unsafe && response.status === 419) {
    await ensureCsrf(true);
    response = await send(path, method, init);
  }
  if (response.status === 204) return undefined as T;
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const body = payload as { message?: string; errors?: Record<string, string[]> } | null;
    const validation = body?.errors ? Object.values(body.errors).flat().join(" ") : "";
    throw new ApiError(body?.message || validation || `خطای سرور (${response.status})`, response.status, body?.errors);
  }
  return payload as T;
}

export type BackendRole = { id: number; name: string; slug: string };
export type BackendUser = { id: number; name: string; email: string; is_active: boolean; roles: BackendRole[] };
export type CategoryRecord = {
  id: number; parent_id: number | null; name: string; slug: string; description: string | null;
  image_path: string | null; icon: string | null; position: number; is_active: boolean; show_in_menu: boolean;
  meta_title?: string | null; meta_description?: string | null; children?: CategoryRecord[];
};
export type ProductRecord = {
  id: number; category_id: number; brand_id: number | null; name: string; slug: string; sku: string;
  model: string | null; short_description: string | null; description: string | null; price_toman: number;
  compare_at_price_toman: number | null; status: "draft" | "active" | "archived"; is_featured: boolean; is_demo: boolean;
  category?: CategoryRecord;
  images?: { id: number; path: string; alt: string | null; position: number; is_primary: boolean }[];
  variants?: { id: number; sku: string; name: string; attributes: Record<string, unknown> | null; price_delta_toman: number; is_active: boolean }[];
};
export type Paginated<T> = {
  data: T[]; current_page: number; last_page: number; per_page: number; total: number;
  from: number | null; to: number | null;
};

export const accountApi = {
  changePassword: (currentPassword: string, newPassword: string) => apiRequest<{ success: boolean; message: string; other_sessions_revoked: number }>("/account/password", {
    method: "POST",
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  }),
};

export const adminApi = {
  login: (email: string, password: string) => apiRequest<{ user: BackendUser }>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  me: () => apiRequest<{ user: BackendUser }>("/auth/me"),
  logout: () => apiRequest<void>("/auth/logout", { method: "POST" }),
  categories: () => apiRequest<CategoryRecord[]>("/admin/categories"),
  createCategory: (data: Partial<CategoryRecord>) => apiRequest<CategoryRecord>("/admin/categories", { method: "POST", body: JSON.stringify(data) }),
  updateCategory: (id: number, data: Partial<CategoryRecord>) => apiRequest<CategoryRecord>(`/admin/categories/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  deleteCategory: (id: number) => apiRequest<void>(`/admin/categories/${id}`, { method: "DELETE" }),
  products: (q = "", page = 1, perPage = 20) => apiRequest<Paginated<ProductRecord>>(`/admin/products?q=${encodeURIComponent(q)}&per_page=${perPage}&page=${page}`),
  createProduct: (data: Partial<ProductRecord>) => apiRequest<ProductRecord>("/admin/products", { method: "POST", body: JSON.stringify(data) }),
  updateProduct: (id: number, data: Partial<ProductRecord>) => apiRequest<ProductRecord>(`/admin/products/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  archiveProduct: (id: number) => apiRequest<void>(`/admin/products/${id}`, { method: "DELETE" }),
  preferences: () => apiRequest<{ global: Record<string, unknown>; personal: Record<string, unknown> }>("/admin/preferences"),
  savePersonalPreferences: (preferences: Record<string, unknown>) => apiRequest<{ personal: Record<string, unknown> }>("/admin/preferences/personal", { method: "PUT", body: JSON.stringify({ preferences }) }),
  saveGlobalPreferences: (preferences: Record<string, unknown>) => apiRequest<{ global: Record<string, unknown> }>("/admin/preferences/global", { method: "PUT", body: JSON.stringify({ preferences }) }),
};

export type CustomerUser = {
  id:number; name:string; email:string; phone:string|null; is_active:boolean;
  first_name?:string|null; last_name?:string|null; birth_date?:string|null; marketing_opt_in?:number|boolean;
};
export type CustomerAddress = {
  id:number; title:string; receiver:string; phone:string; province:string; city:string;
  detail:string; postal_code:string; is_default:number|boolean;
};
export type CustomerNotice = { id:number; title:string; body:string; kind:string; read_at:string|null; created_at:string; unread:boolean };
export type CustomerOrder = {
  id:number; order_number:string; status:string; subtotal_toman:number; discount_toman:number;
  shipping_toman:number; total_toman:number; created_at:string;
};
export type CustomerOrderDetail = {
  order:CustomerOrder & {customer_name:string;customer_phone:string;shipping_snapshot_json:string;note:string|null};
  items:Array<{id:number;product_name:string;sku:string;quantity:number;unit_price_toman:number;line_total_toman:number;product_snapshot_json:string}>;
  history:Array<{from_status:string|null;to_status:string;note:string|null;created_at:string}>;
  payments:Array<{id:number;gateway:string;transaction_id:string|null;status:string;amount_toman:number;created_at:string}>;
};
export const customerApi = {
  register:(name:string,email:string,password:string)=>apiRequest<{user:CustomerUser}>("/customer/register",{method:"POST",body:JSON.stringify({name,email,password})}),
  login:(identity:string,password:string)=>apiRequest<{user:CustomerUser}>("/customer/login",{method:"POST",body:JSON.stringify({identity,password})}),
  me:()=>apiRequest<{user:CustomerUser}>("/customer/me"),
  logout:()=>apiRequest<void>("/customer/logout",{method:"POST"}),
  updateProfile:(data:Partial<CustomerUser>)=>apiRequest<{user:CustomerUser}>("/customer/profile",{method:"PUT",body:JSON.stringify(data)}),
  addresses:()=>apiRequest<{data:CustomerAddress[]}>("/customer/addresses"),
  createAddress:(data:Omit<CustomerAddress,"id">)=>apiRequest<{address:CustomerAddress}>("/customer/addresses",{method:"POST",body:JSON.stringify(data)}),
  updateAddress:(id:number,data:Partial<CustomerAddress>)=>apiRequest<{success:boolean}>("/customer/addresses/"+id,{method:"PUT",body:JSON.stringify(data)}),
  deleteAddress:(id:number)=>apiRequest<void>("/customer/addresses/"+id,{method:"DELETE"}),
  setDefaultAddress:(id:number)=>apiRequest<{success:boolean}>("/customer/addresses/"+id+"/default",{method:"POST"}),
  notifications:()=>apiRequest<{data:CustomerNotice[]}>("/customer/notifications"),
  markNotificationRead:(id:number)=>apiRequest<{success:boolean}>("/customer/notifications/"+id+"/read",{method:"POST"}),
  markAllNotificationsRead:()=>apiRequest<{success:boolean}>("/customer/notifications/read-all",{method:"POST"}),
  wishlist:()=>apiRequest<{data:Array<{id:number;slug:string;name:string;price_toman:number;compare_at_price_toman:number|null;brand_name:string|null;image_path:string|null}>}>("/customer/wishlist"),
  addWishlist:(product_slug:string)=>apiRequest<{success:boolean}>("/customer/wishlist",{method:"POST",body:JSON.stringify({product_slug})}),
  removeWishlist:(productId:number)=>apiRequest<void>("/customer/wishlist/"+productId,{method:"DELETE"}),
  orders:(page=1)=>apiRequest<Paginated<CustomerOrder>>("/customer/orders?page="+page+"&per_page=20"),
  order:(id:number)=>apiRequest<CustomerOrderDetail>("/customer/orders/"+id),
  createOrder:(data:{items:Array<{product_slug:string;quantity:number;variant_id?:number;warranty_code?:string}>;address_id:number;shipping_method?:string;coupon_code?:string;note?:string;payment_method?:"manual_receipt"|"gateway"},idempotencyKey?:string)=>apiRequest<{order:CustomerOrder;payment:{status:string;gateway:string;message:string}}>("/customer/orders",{method:"POST",body:JSON.stringify(data),headers:idempotencyKey?{"Idempotency-Key":idempotencyKey}:undefined}),
  uploadReceipt:(orderId:number,data:{file_name:string;content_type:string;data_base64:string})=>apiRequest<{success:boolean;receipt_id:number;message:string}>("/customer/orders/"+orderId+"/receipt",{method:"POST",body:JSON.stringify(data)}),
};
