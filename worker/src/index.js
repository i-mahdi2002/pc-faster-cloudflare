/**
 * PC FASTER Store API
 * Independent Cloudflare Worker for the PC FASTER storefront and administrator panel.
 * D1 is bound exclusively to this Worker; no AI Agent resource is referenced.
 */
const SESSION_COOKIE = "pcf_session";
const CSRF_COOKIE = "XSRF-TOKEN";
const SESSION_DAYS = 7;

// First-owner bootstrap is restricted to this exact Cloudflare Access app and identity.
// These values are public identifiers, not credentials; Access performs the authentication.
const OWNER_SETUP_ACCESS_AUD = "c9e141584823ae841df23be822164c730dbab683d0f5ec37b02c7c07660b4a26";
const OWNER_SETUP_EMAIL = "mmqb2002@gmail.com";
const OWNER_SETUP_ACCESS_ISSUER = "https://wild-feather-fb5a.cloudflareaccess.com";
const OWNER_SETUP_ACCESS_JWKS_URL = OWNER_SETUP_ACCESS_ISSUER + "/cdn-cgi/access/certs";
let ownerAccessJwks = null;
let ownerAccessJwksExpiresAt = 0;
let ownerAccessJwksPromise = null;

function decodeBase64Url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
    return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
  } catch {
    return null;
  }
}

function decodeAccessJwtHeader(token) {
  try {
    const encoded = String(token || "").split(".")[0];
    const bytes = decodeBase64Url(encoded);
    return bytes ? JSON.parse(new TextDecoder().decode(bytes)) : null;
  } catch {
    return null;
  }
}

/**
 * Verify a Cloudflare Access JWT without trusting forwarded identity headers.
 * The signature, issuer, exact application audience and time claims are checked
 * before the email claim can be used for first-owner authorization.
 */
export async function verifyAccessJwt(token, jwks, nowSeconds = Math.floor(Date.now() / 1000)) {
  try {
    if (typeof token !== "string" || token.length > 12288) return null;
    const parts = token.split(".");
    if (parts.length !== 3 || parts.some(part => !part)) return null;
    const headerBytes = decodeBase64Url(parts[0]);
    const payloadBytes = decodeBase64Url(parts[1]);
    const signature = decodeBase64Url(parts[2]);
    if (!headerBytes || !payloadBytes || !signature) return null;

    const header = JSON.parse(new TextDecoder().decode(headerBytes));
    const claims = JSON.parse(new TextDecoder().decode(payloadBytes));
    if (header?.alg !== "RS256" || typeof header.kid !== "string") return null;
    if (claims?.iss !== OWNER_SETUP_ACCESS_ISSUER) return null;
    const audienceMatches = Array.isArray(claims.aud)
      ? claims.aud.includes(OWNER_SETUP_ACCESS_AUD)
      : claims.aud === OWNER_SETUP_ACCESS_AUD;
    if (!audienceMatches) return null;

    const expiration = Number(claims.exp);
    if (!Number.isFinite(expiration) || expiration <= nowSeconds) return null;
    if (claims.nbf !== undefined && Number(claims.nbf) > nowSeconds + 30) return null;
    if (claims.iat !== undefined && Number(claims.iat) > nowSeconds + 60) return null;
    if (typeof claims.email !== "string" || claims.email.trim().toLowerCase() !== OWNER_SETUP_EMAIL) return null;

    const keyData = Array.isArray(jwks?.keys)
      ? jwks.keys.find(key => key.kid === header.kid && key.kty === "RSA" && (!key.use || key.use === "sig") && (!key.alg || key.alg === "RS256"))
      : null;
    if (!keyData) return null;

    const publicKey = await crypto.subtle.importKey(
      "jwk",
      keyData,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const signedContent = new TextEncoder().encode(parts[0] + "." + parts[1]);
    const validSignature = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      signature,
      signedContent
    );
    return validSignature ? claims : null;
  } catch {
    return null;
  }
}

async function loadOwnerAccessJwks(forceRefresh = false) {
  if (!forceRefresh && ownerAccessJwks && Date.now() < ownerAccessJwksExpiresAt) return ownerAccessJwks;
  if (!forceRefresh && ownerAccessJwksPromise) return ownerAccessJwksPromise;

  const pending = (async () => {
    const response = await fetch(OWNER_SETUP_ACCESS_JWKS_URL, {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error("Cloudflare Access signing keys could not be loaded.");
    const value = await response.json();
    if (!Array.isArray(value?.keys) || value.keys.length === 0) {
      throw new Error("Cloudflare Access returned no signing keys.");
    }
    ownerAccessJwks = value;
    ownerAccessJwksExpiresAt = Date.now() + 5 * 60 * 1000;
    return value;
  })();

  if (!forceRefresh) ownerAccessJwksPromise = pending;
  try {
    return await pending;
  } finally {
    if (!forceRefresh && ownerAccessJwksPromise === pending) ownerAccessJwksPromise = null;
  }
}

async function ownerAccessIdentity(request, ctx) {
  // Prefer the native Access identity when this Worker is the Access entry
  // point. A service-binding invocation may not expose ctx.access, so fall
  // through to the signed assertion header in that case.
  if (ctx?.access?.aud === OWNER_SETUP_ACCESS_AUD) {
    try {
      const identity = await ctx.access.getIdentity();
      if (identity?.email) return identity;
    } catch {
      // Continue with signature verification of the forwarded JWT below.
    }
  }

  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return null;
  try {
    let jwks = await loadOwnerAccessJwks();
    let claims = await verifyAccessJwt(token, jwks);
    const kid = decodeAccessJwtHeader(token)?.kid;
    if (!claims && (!Array.isArray(jwks.keys) || !jwks.keys.some(key => key.kid === kid))) {
      jwks = await loadOwnerAccessJwks(true);
      claims = await verifyAccessJwt(token, jwks);
    }
    return claims ? { email: claims.email, name: claims.name || "" } : null;
  } catch (error) {
    console.error(JSON.stringify({ service: "pc-faster-store-api", action: "owner_access_verification", error: String(error) }));
    return null;
  }
}

function json(data, status = 200, headers = {}) {
  const h = new Headers(headers);
  h.set("Content-Type", "application/json; charset=utf-8");
  h.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers: h });
}

function cookieValue(request, name) {
  const header = request.headers.get("Cookie") || "";
  const found = header.split(";").map(x => x.trim()).find(x => x.startsWith(name + "="));
  return found ? decodeURIComponent(found.slice(name.length + 1)) : null;
}

function randomToken(bytes = 32) {
  const data = new Uint8Array(bytes);
  crypto.getRandomValues(data);
  return Array.from(data, b => b.toString(16).padStart(2, "0")).join("");
}

async function sha256(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}

function cookie(name, value, options = {}) {
  const parts = [name + "=" + encodeURIComponent(value), "Path=/", "Secure", "SameSite=None"];
  if (options.httpOnly) parts.push("HttpOnly");
  if (options.maxAge !== undefined) parts.push("Max-Age=" + options.maxAge);
  return parts.join("; ");
}

function corsHeaders(request) {
  const origin = request.headers.get("Origin");
  const isAllowed = origin && (
    origin === "https://pc-faster-cloudflare.pages.dev" ||
    origin === "https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev" ||
    origin === "https://pc-faster-storefront.mmqb2002-04f.workers.dev" ||
    origin === "http://localhost:5173" ||
    origin === "http://127.0.0.1:5173" ||
    /^https:\/\/[a-z0-9-]+\.pc-faster-cloudflare\.pages\.dev$/.test(origin)
  );
  const headers = new Headers({
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-XSRF-TOKEN",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Max-Age": "86400"
  });
  if (isAllowed) headers.set("Access-Control-Allow-Origin", origin);
  return { headers, allowed: !!isAllowed, origin };
}

function toBool(value) { return value === true || value === 1 || value === "1"; }
function parseJson(value, fallback = null) {
  if (value == null || value === "") return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}
function normalizeProduct(row) {
  return {
    ...row,
    is_featured: toBool(row.is_featured), is_demo: toBool(row.is_demo), contentMode: toBool(row.is_demo) ? "demo" : "verified",
    category: row.category_name ? { id: row.category_id, name: row.category_name, slug: row.category_slug } : null,
    brand: row.brand_name ? { id: row.brand_id, name: row.brand_name, slug: row.brand_slug } : null,
    images: parseJson(row.images_json, []),
    variants: parseJson(row.variants_json, []),
    warranties: parseJson(row.warranties_json, []),
    specs: parseJson(row.specs_json, []),
    in_stock: Number(row.stock_quantity || 0) > 0,
    stock_quantity: Number(row.stock_quantity || 0)
  };
}

async function bodyJson(request) {
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 1024 * 1024) throw new Error("حجم درخواست بیش از حد مجاز است.");
  const value = await request.json().catch(() => null);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("بدنه درخواست معتبر نیست.");
  return value;
}

async function csrf(request, env) {
  const cookieToken = cookieValue(request, CSRF_COOKIE);
  const headerToken = request.headers.get("X-XSRF-TOKEN");
  if (!cookieToken || !headerToken || cookieToken.length < 32 || headerToken !== cookieToken) return false;

  // A browser may hold both customer and administrator sessions at once.
  // Validate the CSRF cookie against either active session, rather than preferring one cookie.
  const sessionTokens = [
    cookieValue(request, SESSION_COOKIE),
    cookieValue(request, "pcf_customer_session")
  ].filter(Boolean);
  if (!sessionTokens.length) return true;

  const hashes = await Promise.all(sessionTokens.map(token => sha256(token)));
  const placeholders = hashes.map(() => "?").join(",");
  const rows = await env.DB.prepare(
    "SELECT csrf_token_hash FROM user_sessions WHERE token_hash IN (" + placeholders + ") AND revoked_at IS NULL AND expires_at > ?"
  ).bind(...hashes, new Date().toISOString()).all();
  const expected = await sha256(cookieToken);
  return (rows.results || []).some(row => row.csrf_token_hash === expected);
}
async function currentUser(request, env, cookieName = SESSION_COOKIE) {
  const token = cookieValue(request, cookieName);
  if (!token) return null;
  const tokenHash = await sha256(token);
  const session = await env.DB.prepare(
    "SELECT s.id AS session_id, u.id, u.name, u.email, u.is_active FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>? AND u.is_active=1 AND u.deleted_at IS NULL LIMIT 1"
  ).bind(tokenHash, new Date().toISOString()).first();
  if (!session) return null;
  const roles = await env.DB.prepare(
    "SELECT r.id,r.name,r.slug FROM roles r JOIN role_user ru ON ru.role_id=r.id WHERE ru.user_id=? ORDER BY r.id"
  ).bind(session.id).all();
  return { ...session, roles: roles.results || [] };
}

async function can(user, permission, env) {
  if (!user) return false;
  if (user.roles.some(role => role.slug === "super-admin")) return true;
  const row = await env.DB.prepare(
    "SELECT 1 AS allowed FROM permission_role pr JOIN permissions p ON p.id=pr.permission_id JOIN role_user ru ON ru.role_id=pr.role_id WHERE ru.user_id=? AND p.slug=? LIMIT 1"
  ).bind(user.id, permission).first();
  return !!row;
}

async function requirePermission(request, env, permission) {
  const user = await currentUser(request, env);
  if (!user) return { error: json({ message: "برای ادامه وارد حساب مدیریتی شوید." }, 401) };
  if (!await can(user, permission, env)) return { error: json({ message: "برای انجام این عملیات مجوز کافی ندارید." }, 403) };
  return { user };
}

async function categoryTree(env, includeInactive = false) {
  const filter = includeInactive ? "" : "WHERE is_active=1 AND show_in_menu=1";
  const rows = await env.DB.prepare(
    "SELECT id,parent_id,name,slug,description,image_path,icon,position,is_active,show_in_menu,meta_title,meta_description FROM categories " + filter + " ORDER BY position,name"
  ).all();
  const map = new Map();
  for (const row of rows.results || []) map.set(row.id, { ...row, is_active: toBool(row.is_active), show_in_menu: toBool(row.show_in_menu), children: [] });
  const roots = [];
  for (const item of map.values()) {
    if (item.parent_id && map.has(item.parent_id)) map.get(item.parent_id).children.push(item);
    else roots.push(item);
  }
  return roots;
}

// Demo catalog entries are visible only through the dedicated Preview storefront.
// The Service Binding preserves the incoming storefront request URL, so Production
// cannot opt into demo records by adding a query parameter or spoofing a header.
const PREVIEW_STOREFRONT_HOST = "pc-faster-storefront-preview.mmqb2002-04f.workers.dev";

function isPreviewStorefrontRequest(request) {
  try {
    return new URL(request.url).hostname.toLowerCase() === PREVIEW_STOREFRONT_HOST;
  } catch {
    return false;
  }
}

async function productBySlug(env, slug, includePreviewDemo = false) {
  const row = await env.DB.prepare(
    "SELECT p.*,c.name AS category_name,c.slug AS category_slug,b.name AS brand_name,b.slug AS brand_slug," +
    "(SELECT COALESCE(SUM(i.quantity-i.reserved_quantity),0) FROM inventories i WHERE i.product_id=p.id) AS stock_quantity," +
    "(SELECT json_group_array(json_object('id',x.id,'path',x.path,'alt',x.alt,'position',x.position,'is_primary',x.is_primary)) FROM (SELECT * FROM product_images WHERE product_id=p.id ORDER BY is_primary DESC,position) x) AS images_json," +
    "(SELECT json_group_array(json_object('id',v.id,'sku',v.sku,'name',v.name,'attributes',json(v.attributes_json),'price_delta_toman',v.price_delta_toman,'is_active',v.is_active,'stock_quantity',(SELECT COALESCE(SUM(i.quantity-i.reserved_quantity),0) FROM inventories i WHERE i.variant_id=v.id))) FROM product_variants v WHERE v.product_id=p.id AND v.is_active=1) AS variants_json," +
    "(SELECT json_group_array(json_object('label',a.name,'value',av.value)) FROM product_attribute_values pav JOIN attribute_values av ON av.id=pav.attribute_value_id JOIN attributes a ON a.id=av.attribute_id WHERE pav.product_id=p.id) AS specs_json," +
    "(SELECT json_group_array(json_object('code',w.code,'label',w.label,'months',w.months,'price_delta_toman',w.price_delta_toman)) FROM product_warranties w WHERE w.product_id=p.id AND w.is_active=1) AS warranties_json " +
    "FROM products p LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id WHERE p.slug=? AND p.status='active' AND p.deleted_at IS NULL " +
    (includePreviewDemo ? "" : "AND p.is_demo=0 ") + "LIMIT 1"
  ).bind(slug).first();
  return row ? normalizeProduct(row) : null;
}

async function publicProducts(url, env, includePreviewDemo = false) {
  const page = Math.max(1, Number(url.searchParams.get("page") || 1));
  const perPage = Math.min(60, Math.max(1, Number(url.searchParams.get("per_page") || 24)));
  const q = (url.searchParams.get("q") || "").trim();
  const category = url.searchParams.get("category");
  const brand = url.searchParams.get("brand");
  const min = url.searchParams.get("min_price");
  const max = url.searchParams.get("max_price");
  const stock = url.searchParams.get("in_stock");
  const sale = url.searchParams.get("on_sale");
  const where = ["p.status='active'", "p.deleted_at IS NULL", "c.is_active=1"];
  // Keep sample rows out of Production by default; only the Preview storefront
  // passes includePreviewDemo after the exact hostname check above.
  if (!includePreviewDemo) where.push("p.is_demo=0");
  const values = [];
  if (q) { where.push("(p.name LIKE ? OR p.model LIKE ? OR p.sku LIKE ? OR p.short_description LIKE ?)"); values.push("%"+q+"%","%"+q+"%","%"+q+"%","%"+q+"%"); }
  if (category) { where.push("(c.slug=? OR c.parent_id IN (SELECT id FROM categories WHERE slug=?))"); values.push(category,category); }
  if (brand) { where.push("(b.slug=? OR b.name=?)"); values.push(brand,brand); }
  if (min !== null && min !== "") { where.push("p.price_toman>=?"); values.push(Math.max(0,Number(min))); }
  if (max !== null && max !== "") { where.push("p.price_toman<=?"); values.push(Math.max(0,Number(max))); }
  if (stock === "1" || stock === "true") where.push("EXISTS(SELECT 1 FROM inventories i WHERE i.product_id=p.id AND i.quantity>i.reserved_quantity)");
  if (sale === "1" || sale === "true") where.push("p.compare_at_price_toman IS NOT NULL AND p.compare_at_price_toman>p.price_toman");
  const orderMap = { newest:"p.created_at DESC", price_asc:"p.price_toman ASC", price_desc:"p.price_toman DESC", name:"p.name COLLATE NOCASE ASC", featured:"p.is_featured DESC,p.created_at DESC" };
  const sort = orderMap[url.searchParams.get("sort")] || orderMap.featured;
  const condition = where.join(" AND ");
  const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id WHERE "+condition).bind(...values).first();
  const total = Number(count?.total || 0);
  const offset = (page - 1) * perPage;
  const result = await env.DB.prepare(
    "SELECT p.*,c.name AS category_name,c.slug AS category_slug,b.name AS brand_name,b.slug AS brand_slug,"+
    "(SELECT COALESCE(SUM(i.quantity-i.reserved_quantity),0) FROM inventories i WHERE i.product_id=p.id) AS stock_quantity,"+
    "(SELECT json_group_array(json_object('id',x.id,'path',x.path,'alt',x.alt,'position',x.position,'is_primary',x.is_primary)) FROM (SELECT * FROM product_images WHERE product_id=p.id ORDER BY is_primary DESC,position LIMIT 6) x) AS images_json,"+
    "(SELECT json_group_array(json_object('id',v.id,'sku',v.sku,'name',v.name,'attributes',json(v.attributes_json),'price_delta_toman',v.price_delta_toman,'is_active',v.is_active,'stock_quantity',(SELECT COALESCE(SUM(i.quantity-i.reserved_quantity),0) FROM inventories i WHERE i.variant_id=v.id))) FROM product_variants v WHERE v.product_id=p.id AND v.is_active=1) AS variants_json,"+
    "(SELECT json_group_array(json_object('label',a.name,'value',av.value)) FROM product_attribute_values pav JOIN attribute_values av ON av.id=pav.attribute_value_id JOIN attributes a ON a.id=av.attribute_id WHERE pav.product_id=p.id) AS specs_json,"+
      "(SELECT json_group_array(json_object('code',w.code,'label',w.label,'months',w.months,'price_delta_toman',w.price_delta_toman)) FROM product_warranties w WHERE w.product_id=p.id AND w.is_active=1) AS warranties_json "+
    "FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id WHERE "+condition+" ORDER BY "+sort+" LIMIT ? OFFSET ?"
  ).bind(...values,perPage,offset).all();
  return { data:(result.results||[]).map(normalizeProduct), current_page:page, last_page:Math.max(1,Math.ceil(total/perPage)), per_page:perPage, total, from:total?offset+1:null, to:total?Math.min(offset+perPage,total):null };
}

async function audit(env, userId, action, type, id, request, before = null, after = null) {
  await env.DB.prepare("INSERT INTO audit_logs(user_id,action,subject_type,subject_id,before_json,after_json,ip_address,user_agent) VALUES(?,?,?,?,?,?,?,?)")
    .bind(userId,action,type,id,before?JSON.stringify(before):null,after?JSON.stringify(after):null,request.headers.get("CF-Connecting-IP"),request.headers.get("User-Agent")).run();
}

async function adminCategory(request, env, id, method) {
  const gate = await requirePermission(request, env, "categories.manage");
  if (gate.error) return gate.error;
  if (method !== "GET" && !await csrf(request, env)) return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
  if (method === "GET") return json(await categoryTree(env,true));
  if (method === "POST" || method === "PUT") {
    const data = await bodyJson(request);
    const name = String(data.name || "").trim();
    const slug = String(data.slug || "").trim();
    if (!name || !/^[A-Za-z0-9_-]{1,180}$/.test(slug)) return json({message:"نام و شناسه دسته‌بندی معتبر الزامی است."},422);
    const fields = [data.parent_id || null,name,slug,data.description || null,data.image_path || null,data.icon || null,Number(data.position||0),data.is_active===false?0:1,data.show_in_menu===false?0:1,data.meta_title||null,data.meta_description||null];
    if (method === "POST") {
      const result = await env.DB.prepare("INSERT INTO categories(parent_id,name,slug,description,image_path,icon,position,is_active,show_in_menu,meta_title,meta_description) VALUES(?,?,?,?,?,?,?,?,?,?,?)").bind(...fields).run();
      await audit(env,gate.user.id,"category.created","category",result.meta.last_row_id,request,null,data);
      return json({id:result.meta.last_row_id,parent_id:fields[0],name,slug,description:fields[3],image_path:fields[4],icon:fields[5],position:fields[6],is_active:!!fields[7],show_in_menu:!!fields[8],meta_title:fields[9],meta_description:fields[10],children:[]},201);
    }
    const before = await env.DB.prepare("SELECT * FROM categories WHERE id=?").bind(id).first();
    if (!before) return json({message:"دسته‌بندی پیدا نشد."},404);
    await env.DB.prepare("UPDATE categories SET parent_id=?,name=?,slug=?,description=?,image_path=?,icon=?,position=?,is_active=?,show_in_menu=?,meta_title=?,meta_description=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(...fields,id).run();
    await audit(env,gate.user.id,"category.updated","category",id,request,before,data);
    return json({id,...data,children:[]});
  }
  if (method === "DELETE") {
    const uses = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM products WHERE category_id=?) AS products,(SELECT COUNT(*) FROM categories WHERE parent_id=?) AS children").bind(id,id).first();
    if (Number(uses?.products||0)+Number(uses?.children||0)>0) return json({message:"این دسته‌بندی دارای محصول یا زیردسته است و قابل حذف نیست."},409);
    const before = await env.DB.prepare("SELECT * FROM categories WHERE id=?").bind(id).first();
    if (!before) return json({message:"دسته‌بندی پیدا نشد."},404);
    await env.DB.prepare("DELETE FROM categories WHERE id=?").bind(id).run();
    await audit(env,gate.user.id,"category.deleted","category",id,request,before,null);
    return new Response(null,{status:204});
  }
  return json({message:"روش درخواست پشتیبانی نمی‌شود."},405);
}

async function adminProducts(request, env, id, method, url) {
  const gate = await requirePermission(request, env, "products.manage");
  if (gate.error) return gate.error;
  if (method !== "GET" && !await csrf(request, env)) return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
  if (method === "GET" && !id) {
    const page = Math.max(1,Number(url.searchParams.get("page")||1));
    const perPage = Math.min(100,Math.max(1,Number(url.searchParams.get("per_page")||20)));
    const q = (url.searchParams.get("q")||"").trim();
    const where = ["p.deleted_at IS NULL"];
    const values = [];
    if(q){where.push("(p.name LIKE ? OR p.sku LIKE ? OR p.model LIKE ?)");values.push("%"+q+"%","%"+q+"%","%"+q+"%");}
    const condition = where.join(" AND ");
    const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM products p WHERE "+condition).bind(...values).first();
    const total = Number(count?.total||0), offset=(page-1)*perPage;
    const rows = await env.DB.prepare(
      "SELECT p.*,c.name AS category_name,c.slug AS category_slug,b.name AS brand_name,b.slug AS brand_slug,"+
      "(SELECT json_group_array(json_object('id',x.id,'path',x.path,'alt',x.alt,'position',x.position,'is_primary',x.is_primary)) FROM (SELECT * FROM product_images WHERE product_id=p.id ORDER BY position) x) AS images_json,"+
      "(SELECT json_group_array(json_object('id',v.id,'sku',v.sku,'name',v.name,'attributes',json(v.attributes_json),'price_delta_toman',v.price_delta_toman,'is_active',v.is_active)) FROM product_variants v WHERE v.product_id=p.id) AS variants_json "+
      "FROM products p LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id WHERE "+condition+" ORDER BY p.updated_at DESC LIMIT ? OFFSET ?"
    ).bind(...values,perPage,offset).all();
    const data=(rows.results||[]).map(row=>({...normalizeProduct(row),is_featured:toBool(row.is_featured)}));
    return json({data,current_page:page,last_page:Math.max(1,Math.ceil(total/perPage)),per_page:perPage,total,from:total?offset+1:null,to:total?Math.min(total,offset+perPage):null});
  }
  if(method==="POST" || method==="PUT"){
    const d=await bodyJson(request);
    if (typeof d.is_demo !== "boolean") {
      return json({message:"وضعیت محتوای آزمایشی باید صریحاً مشخص شود."},422);
    }
    const name=String(d.name||"").trim(), slug=String(d.slug||"").trim(), sku=String(d.sku||"").trim();
    const categoryId=Number(d.category_id), price=Number(d.price_toman);
    if(!name||!slug||!sku||!Number.isSafeInteger(categoryId)||categoryId<1||!Number.isSafeInteger(price)||price<0) return json({message:"نام، slug، SKU، دسته و قیمت معتبر الزامی است."},422);
    const category=await env.DB.prepare("SELECT id FROM categories WHERE id=?").bind(categoryId).first();
    if(!category) return json({message:"دسته‌بندی انتخاب‌شده وجود ندارد."},422);
    const fields=[categoryId,d.brand_id?Number(d.brand_id):null,name,slug,sku,d.model||null,d.short_description||null,d.description||null,price,d.compare_at_price_toman==null||d.compare_at_price_toman===""?null:Number(d.compare_at_price_toman),["draft","active","archived"].includes(d.status)?d.status:"draft",d.is_featured?1:0,d.is_demo?1:0];
    if(method==="POST"){
      const result=await env.DB.prepare("INSERT INTO products(category_id,brand_id,name,slug,sku,model,short_description,description,price_toman,compare_at_price_toman,status,is_featured,is_demo) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(...fields).run();
      await env.DB.prepare("INSERT OR IGNORE INTO inventories(warehouse_id,product_id,quantity,reserved_quantity,low_stock_threshold) SELECT id,?,0,0,2 FROM warehouses ORDER BY id LIMIT 1").bind(result.meta.last_row_id).run();
      await audit(env,gate.user.id,"product.created","product",result.meta.last_row_id,request,null,d);
      return json({id:result.meta.last_row_id,category_id:categoryId,brand_id:fields[1],name,slug,sku,model:fields[5],short_description:fields[6],description:fields[7],price_toman:price,compare_at_price_toman:fields[9],status:fields[10],is_featured:!!fields[11],is_demo:!!fields[12],category:null,images:[],variants:[]},201);
    }
    const before=await env.DB.prepare("SELECT * FROM products WHERE id=? AND deleted_at IS NULL").bind(id).first();
    if(!before) return json({message:"محصول پیدا نشد."},404);
    await env.DB.prepare("UPDATE products SET category_id=?,brand_id=?,name=?,slug=?,sku=?,model=?,short_description=?,description=?,price_toman=?,compare_at_price_toman=?,status=?,is_featured=?,is_demo=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(...fields,id).run();
    await audit(env,gate.user.id,"product.updated","product",id,request,before,d);
    return json({id,...d,category:null,images:[],variants:[]});
  }
  if(method==="DELETE" && id){
    const before=await env.DB.prepare("SELECT * FROM products WHERE id=? AND deleted_at IS NULL").bind(id).first();
    if(!before)return json({message:"محصول پیدا نشد."},404);
    await env.DB.prepare("UPDATE products SET status='archived',deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(id).run();
    await audit(env,gate.user.id,"product.archived","product",id,request,before,{status:"archived"});
    return new Response(null,{status:204});
  }
  return json({message:"روش درخواست پشتیبانی نمی‌شود."},405);
}

async function preferences(request, env, method, scope) {
  const user = await currentUser(request, env);
  if (!user) return json({message:"برای ادامه وارد حساب مدیریتی شوید."},401);
  if (!user.roles.some(role => ["super-admin","catalog-manager","order-manager","inventory-manager","content-manager"].includes(role.slug))) return json({message:"این مسیر فقط برای حساب‌های مدیریتی در دسترس است."},403);
  if (scope === "global" && !await can(user,"settings.manage_global",env)) return json({message:"مجوز تغییر تنظیمات سراسری را ندارید."},403);
  if (method === "GET") {
    const [globalRow,personalRow] = await Promise.all([
      env.DB.prepare("SELECT value_json FROM store_settings WHERE key='admin_preferences_global'").first(),
      env.DB.prepare("SELECT preferences_json FROM admin_preferences WHERE user_id=?").bind(user.id).first()
    ]);
    return json({global:parseJson(globalRow?.value_json,{}),personal:parseJson(personalRow?.preferences_json,{})});
  }
  if (!await csrf(request, env)) return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
  const data=await bodyJson(request);
  const prefs=JSON.stringify(data.preferences||{});
  if(scope==="global"){
    await env.DB.prepare("INSERT INTO store_settings(key,value_json,is_public,updated_by) VALUES('admin_preferences_global',?,0,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_by=excluded.updated_by,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(prefs,user.id).run();
    return json({global:JSON.parse(prefs)});
  }
  await env.DB.prepare("INSERT INTO admin_preferences(user_id,preferences_json) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET preferences_json=excluded.preferences_json,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(user.id,prefs).run();
  return json({personal:JSON.parse(prefs)});
}


async function customerAuthRoutes(request, env, path) {
  const method = request.method;
  if (path === "/customer/register" && method === "POST") {
    if (!await csrf(request, env)) return json({ message: "درخواست از نظر CSRF معتبر نیست." }, 419);
    const d = await bodyJson(request);
    const name = String(d.name || "").trim();
    const email = String(d.email || "").trim().toLowerCase();
    const password = String(d.password || "");
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10 || password.length > 200) return json({ message: "نام، ایمیل معتبر و رمز عبور حداقل ۱۰ کاراکتری الزامی است." }, 422);
    const exists = await env.DB.prepare("SELECT id FROM users WHERE email=? COLLATE NOCASE").bind(email).first();
    if (exists) return json({ message: "این ایمیل قبلاً ثبت شده است." }, 409);
    const salt = randomToken(16), iterations = 150000;
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: Uint8Array.from(salt.match(/.{2}/g), x => parseInt(x, 16)), iterations, hash: "SHA-256" }, key, 256);
    const hash = Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, "0")).join("");
    const user = await env.DB.prepare("INSERT INTO users(name,email,password_hash,is_active) VALUES(?,?,?,1)").bind(name,email,"pbkdf2$"+iterations+"$"+salt+"$"+hash).run();
    const userId = Number(user.meta.last_row_id);
    await env.DB.prepare("INSERT INTO customer_profiles(user_id,first_name) VALUES(?,?)").bind(userId,name).run();
    return customerSessionResponse(request,env,{id:userId,name,email,is_active:1});
  }
  if (path === "/customer/login" && method === "POST") {
    if (!await csrf(request, env)) return json({ message: "درخواست از نظر CSRF معتبر نیست." }, 419);
    const d = await bodyJson(request), identity = String(d.identity || d.email || "").trim().toLowerCase(), password = String(d.password || "");
    if (!identity || !password || password.length > 200) return json({ message: "اطلاعات ورود معتبر نیست." }, 422);
    const user = await env.DB.prepare("SELECT id,name,email,password_hash,is_active FROM users WHERE (email=? COLLATE NOCASE OR phone=?) AND deleted_at IS NULL").bind(identity,identity).first();
    let valid = false;
    if (user && toBool(user.is_active)) {
      const p = String(user.password_hash || "").split("$"), iterations = Number(p[1]);
      if (p.length === 4 && p[0] === "pbkdf2" && Number.isInteger(iterations) && iterations >= 10000 && iterations <= 1000000) {
        const salt = Uint8Array.from(p[2].match(/.{2}/g) || [], x => parseInt(x,16));
        const key = await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
        const bits = await crypto.subtle.deriveBits({name:"PBKDF2",salt,iterations,hash:"SHA-256"},key,256);
        const actual = Array.from(new Uint8Array(bits),b=>b.toString(16).padStart(2,"0")).join("");
        valid = actual.length === p[3].length && actual === p[3];
      }
    }
    const ih = await sha256(identity), ip = await sha256(request.headers.get("CF-Connecting-IP") || "unknown");
    const cutoff = new Date(Date.now() - 900000).toISOString();
    const attempts = await env.DB.prepare("SELECT COUNT(*) AS hits FROM login_attempts WHERE identity_hash=? AND ip_hash=? AND succeeded=0 AND attempted_at>?").bind(ih,ip,cutoff).first();
    if (Number(attempts?.hits || 0) >= 8) return json({message:"تعداد تلاش‌های ورود بیش از حد مجاز است."},429);
    await env.DB.prepare("INSERT INTO login_attempts(identity_hash,ip_hash,succeeded) VALUES(?,?,?)").bind(ih,ip,valid?1:0).run();
    if (!valid) return json({message:"ایمیل یا رمز عبور اشتباه است."},401);
    return customerSessionResponse(request,env,user);
  }
  if (path === "/customer/me" && method === "GET") {
    const user = await currentUser(request,env,"pcf_customer_session");
    if (!user) return json({message:"نشست مشتری معتبر نیست."},401);
    const profile = await env.DB.prepare("SELECT u.id,u.name,u.email,u.phone,p.first_name,p.last_name,p.birth_date,p.marketing_opt_in FROM users u LEFT JOIN customer_profiles p ON p.user_id=u.id WHERE u.id=?").bind(user.id).first();
    return json({user:profile});
  }
  if (path === "/customer/logout" && method === "POST") {
    if (!await csrf(request,env)) return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
    const token = cookieValue(request,"pcf_customer_session");
    if (token) await env.DB.prepare("UPDATE user_sessions SET revoked_at=? WHERE token_hash=?").bind(new Date().toISOString(),await sha256(token)).run();
    const h = new Headers();
    h.append("Set-Cookie",cookie("pcf_customer_session","",{httpOnly:true,maxAge:0}));
    return new Response(null,{status:204,headers:h});
  }

  return null;
}
async function customerSessionResponse(request,env,user) {
  const csrfToken = cookieValue(request,CSRF_COOKIE);
  if (!csrfToken) return json({message:"توکن امنیتی معتبر نیست."},419);
  const token = randomToken(), expires = new Date(Date.now()+SESSION_DAYS*86400000).toISOString();
  await env.DB.prepare("INSERT INTO user_sessions(id,user_id,token_hash,csrf_token_hash,ip_address,user_agent,expires_at) VALUES(?,?,?,?,?,?,?)")
    .bind(crypto.randomUUID(),user.id,await sha256(token),await sha256(csrfToken),request.headers.get("CF-Connecting-IP"),request.headers.get("User-Agent"),expires).run();
  const h = new Headers({"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
  h.append("Set-Cookie",cookie("pcf_customer_session",token,{httpOnly:true,maxAge:SESSION_DAYS*86400}));
  h.append("Set-Cookie",cookie(CSRF_COOKIE,csrfToken,{maxAge:SESSION_DAYS*86400}));
  return new Response(JSON.stringify({user:{id:user.id,name:user.name,email:user.email,phone:user.phone||null,is_active:true,roles:[]}}),{status:200,headers:h});
}


async function customerDataRoutes(request, env, path, url) {
  const method = request.method;
  const user = await currentUser(request, env, "pcf_customer_session");
  if (!user) return json({ message: "برای مشاهده این بخش وارد حساب مشتری شوید." }, 401);

  if (path === "/customer/profile" && method === "PUT") {
    if (!await csrf(request, env)) return json({ message: "درخواست از نظر CSRF معتبر نیست." }, 419);
    const d = await bodyJson(request);
    const name = String(d.name || user.name).trim();
    const phone = String(d.phone || "").trim();
    if (name.length < 2 || (phone && !/^[+0-9۰-۹\- ]{8,20}$/.test(phone))) return json({ message: "نام یا شماره تلفن معتبر نیست." }, 422);
    const duplicate = phone ? await env.DB.prepare("SELECT id FROM users WHERE phone=? AND id<>?").bind(phone, user.id).first() : null;
    if (duplicate) return json({ message: "این شماره تلفن متعلق به حساب دیگری است." }, 409);
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET name=?,phone=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(name, phone || null, user.id),
      env.DB.prepare("INSERT INTO customer_profiles(user_id,first_name,last_name,birth_date,marketing_opt_in) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET first_name=excluded.first_name,last_name=excluded.last_name,birth_date=excluded.birth_date,marketing_opt_in=excluded.marketing_opt_in,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(user.id, d.first_name || null, d.last_name || null, d.birth_date || null, d.marketing_opt_in ? 1 : 0)
    ]);
    const profile = await env.DB.prepare("SELECT u.id,u.name,u.email,u.phone,p.first_name,p.last_name,p.birth_date,p.marketing_opt_in FROM users u LEFT JOIN customer_profiles p ON p.user_id=u.id WHERE u.id=?").bind(user.id).first();
    return json({ user: profile });
  }

  if (path === "/customer/addresses" && method === "GET") {
    const rows = await env.DB.prepare("SELECT id,title,receiver,phone,province,city,detail,postal_code,is_default FROM customer_addresses WHERE user_id=? ORDER BY is_default DESC,id DESC").bind(user.id).all();
    return json({ data: rows.results || [] });
  }

  if (path === "/customer/addresses" && method === "POST") {
    if (!await csrf(request, env)) return json({ message: "درخواست از نظر CSRF معتبر نیست." }, 419);
    const d = await bodyJson(request);
    const fields = ["title","receiver","phone","province","city","detail","postal_code"];
    if (fields.some(k => !String(d[k] || "").trim())) return json({ message: "تمام فیلدهای نشانی الزامی هستند." }, 422);
    const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM customer_addresses WHERE user_id=?").bind(user.id).first();
    const isDefault = d.is_default || Number(count?.total || 0) === 0 ? 1 : 0;
    const values = fields.map(k => String(d[k]).trim());
    if (isDefault) await env.DB.prepare("UPDATE customer_addresses SET is_default=0 WHERE user_id=?").bind(user.id).run();
    const result = await env.DB.prepare("INSERT INTO customer_addresses(user_id,title,receiver,phone,province,city,detail,postal_code,is_default) VALUES(?,?,?,?,?,?,?,?,?)").bind(user.id, ...values, isDefault).run();
    const address = await env.DB.prepare("SELECT id,title,receiver,phone,province,city,detail,postal_code,is_default FROM customer_addresses WHERE id=? AND user_id=?").bind(result.meta.last_row_id,user.id).first();
    return json({ address }, 201);
  }

  const addressMatch = path.match(/^\/customer\/addresses\/(\d+)(?:\/(default))?$/);
  if (addressMatch) {
    const id = Number(addressMatch[1]);
    const address = await env.DB.prepare("SELECT * FROM customer_addresses WHERE id=? AND user_id=?").bind(id,user.id).first();
    if (!address) return json({ message: "نشانی پیدا نشد." }, 404);
    if (addressMatch[2] && (method === "POST" || method === "PUT")) {
      if (!await csrf(request,env)) return json({ message: "درخواست از نظر CSRF معتبر نیست." }, 419);
      await env.DB.batch([
        env.DB.prepare("UPDATE customer_addresses SET is_default=0 WHERE user_id=?").bind(user.id),
        env.DB.prepare("UPDATE customer_addresses SET is_default=1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND user_id=?").bind(id,user.id)
      ]);
      return json({ success: true });
    }
    if (method === "PUT") {
      if (!await csrf(request,env)) return json({ message: "درخواست از نظر CSRF معتبر نیست." }, 419);
      const d = await bodyJson(request), keys = ["title","receiver","phone","province","city","detail","postal_code"];
      const values = keys.map(k => String(d[k] ?? address[k]).trim());
      if (values.some(v => !v)) return json({ message: "اطلاعات نشانی کامل نیست." }, 422);
      await env.DB.prepare("UPDATE customer_addresses SET title=?,receiver=?,phone=?,province=?,city=?,detail=?,postal_code=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND user_id=?").bind(...values,id,user.id).run();
      return json({ success: true });
    }
    if (method === "DELETE") {
      if (!await csrf(request,env)) return json({ message: "درخواست از نظر CSRF معتبر نیست." }, 419);
      await env.DB.batch([
        env.DB.prepare("DELETE FROM customer_addresses WHERE id=? AND user_id=?").bind(id,user.id),
        env.DB.prepare("UPDATE customer_addresses SET is_default=1 WHERE id=(SELECT id FROM customer_addresses WHERE user_id=? ORDER BY id DESC LIMIT 1) AND NOT EXISTS(SELECT 1 FROM customer_addresses WHERE user_id=? AND is_default=1)").bind(user.id,user.id)
      ]);
      return new Response(null,{status:204});
    }
  }

  if (path === "/customer/notifications" && method === "GET") {
    const rows = await env.DB.prepare("SELECT id,title,body,kind,read_at,created_at FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100").bind(user.id).all();
    return json({ data: (rows.results || []).map(x => ({ ...x, unread: !x.read_at })) });
  }
  if (path === "/customer/notifications/read-all" && method === "POST") {
    if (!await csrf(request,env)) return json({ message: "درخواست از نظر CSRF معتبر نیست." }, 419);
    await env.DB.prepare("UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL").bind(new Date().toISOString(),user.id).run();
    return json({ success: true });
  }
  const noticeMatch = path.match(/^\/customer\/notifications\/(\d+)\/read$/);
  if (noticeMatch && method === "POST") {
    if (!await csrf(request,env)) return json({ message: "درخواست از نظر CSRF معتبر نیست." }, 419);
    const result = await env.DB.prepare("UPDATE notifications SET read_at=? WHERE id=? AND user_id=?").bind(new Date().toISOString(),Number(noticeMatch[1]),user.id).run();
    return json({ success: Number(result.meta.changes || 0) > 0 });
  }

  if (path === "/customer/wishlist" && method === "GET") {
    const rows = await env.DB.prepare("SELECT p.id,p.slug,p.name,p.price_toman,p.compare_at_price_toman,b.name AS brand_name,(SELECT path FROM product_images i WHERE i.product_id=p.id ORDER BY is_primary DESC,position LIMIT 1) AS image_path FROM wishlist_items w JOIN products p ON p.id=w.product_id LEFT JOIN brands b ON b.id=p.brand_id WHERE w.user_id=? AND p.status='active' AND p.deleted_at IS NULL AND p.is_demo=0 ORDER BY w.created_at DESC").bind(user.id).all();
    return json({ data: rows.results || [] });
  }
  if (path === "/customer/wishlist" && method === "POST") {
    if (!await csrf(request,env)) return json({ message: "درخواست از نظر CSRF معتبر نیست." }, 419);
    const d = await bodyJson(request), slug = String(d.product_slug || "").trim();
    const p = await env.DB.prepare("SELECT id FROM products WHERE slug=? AND status='active' AND deleted_at IS NULL AND is_demo=0").bind(slug).first();
    if (!p) return json({ message: "محصول معتبر پیدا نشد." }, 404);
    await env.DB.prepare("INSERT OR IGNORE INTO wishlist_items(user_id,product_id) VALUES(?,?)").bind(user.id,p.id).run();
    return json({ success: true }, 201);
  }
  const wishlistMatch = path.match(/^\/customer\/wishlist\/(\d+)$/);
  if (wishlistMatch && method === "DELETE") {
    if (!await csrf(request,env)) return json({ message: "درخواست از نظر CSRF معتبر نیست." }, 419);
    await env.DB.prepare("DELETE FROM wishlist_items WHERE user_id=? AND product_id=?").bind(user.id,Number(wishlistMatch[1])).run();
    return new Response(null,{status:204});
  }

  if (path === "/customer/orders" && method === "GET") {
    const page = Math.max(1,Number(url.searchParams.get("page") || 1));
    const perPage = Math.min(50,Math.max(1,Number(url.searchParams.get("per_page") || 10)));
    const offset = (page - 1) * perPage;
    const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM orders WHERE user_id=?").bind(user.id).first();
    const rows = await env.DB.prepare("SELECT id,order_number,status,subtotal_toman,discount_toman,shipping_toman,total_toman,created_at FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT ? OFFSET ?").bind(user.id,perPage,offset).all();
    const total = Number(count?.total || 0);
    return json({ data: rows.results || [], current_page: page, last_page: Math.max(1,Math.ceil(total/perPage)), per_page: perPage, total, from: total ? offset+1 : null, to: total ? Math.min(offset+perPage,total) : null });
  }
  const orderMatch = path.match(/^\/customer\/orders\/(\d+)$/);
  if (orderMatch && method === "GET") {
    const id = Number(orderMatch[1]);
    const order = await env.DB.prepare("SELECT * FROM orders WHERE id=? AND user_id=?").bind(id,user.id).first();
    if (!order) return json({ message: "سفارش پیدا نشد." }, 404);
    const [items,history,payments,receipts] = await Promise.all([
      env.DB.prepare("SELECT * FROM order_items WHERE order_id=? ORDER BY id").bind(id).all(),
      env.DB.prepare("SELECT from_status,to_status,note,created_at FROM order_status_history WHERE order_id=? ORDER BY id").bind(id).all(),
      env.DB.prepare("SELECT id,gateway,transaction_id,status,amount_toman,gateway_payload_json,created_at FROM payments WHERE order_id=? ORDER BY id DESC").bind(id).all(),
      env.DB.prepare("SELECT id,payment_id,file_name,content_type,file_size,status,review_note,created_at,reviewed_at FROM payment_receipts WHERE order_id=? AND user_id=? ORDER BY id DESC").bind(id,user.id).all()
    ]);
    return json({ order, items: items.results || [], history: history.results || [], payments: payments.results || [], receipts:receipts.results||[] });
  }

  if (path === "/customer/orders" && method === "POST") {
    if (!await csrf(request,env)) return json({ message: "درخواست از نظر CSRF معتبر نیست." }, 419);
    const d = await bodyJson(request);
    return createCustomerOrderIdempotent(request, env, user, d);
  }

  const receiptParts = path.split("/");
  if (receiptParts[1] === "customer" && receiptParts[2] === "orders" && receiptParts[4] === "receipt" && receiptParts.length === 5 && method === "POST") {
    if (!await csrf(request, env)) return json({ message: "درخواست از نظر CSRF معتبر نیست." }, 419);
    const orderId = Number(receiptParts[3]);
    const order = await env.DB.prepare("SELECT id,status FROM orders WHERE id=? AND user_id=?").bind(orderId,user.id).first();
    if (!order) return json({ message: "سفارش پیدا نشد." }, 404);
    if (!["awaiting_payment","pending"].includes(order.status)) return json({ message: "وضعیت سفارش اجازه ارسال رسید نمی‌دهد." }, 409);
    const payment = await env.DB.prepare("SELECT id,status,gateway FROM payments WHERE order_id=? ORDER BY id DESC LIMIT 1").bind(orderId).first();
    if (!payment || payment.gateway !== "manual_receipt" || payment.status === "successful") return json({ message: "این سفارش در انتظار رسید دستی نیست." }, 409);
    const d = await bodyJson(request), mime=String(d.content_type||"").toLowerCase();
    const allowed = ["image/jpeg","image/png","image/webp"];
    const encoded = String(d.data_base64||"").replace(/^data:image\/(?:jpeg|png|webp);base64,/i,"").replace(/\s/g,"");
    if (!allowed.includes(mime) || !encoded || encoded.length>720000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return json({message:"فایل رسید باید JPG، PNG یا WebP و حداکثر ۵۲۰ کیلوبایت باشد."},422);
    let bytes; try { const binary=atob(encoded); bytes=Uint8Array.from(binary,ch=>ch.charCodeAt(0)); } catch { return json({message:"محتوای تصویر معتبر نیست."},422); }
    if (!bytes.length || bytes.length>524288) return json({message:"حجم تصویر بیش از حد مجاز است."},422);
    const jpeg=bytes.length>3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
    const png=bytes.length>8&&bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71;
    const webp=bytes.length>12&&String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP";
    if (!(mime==="image/jpeg"&&jpeg) && !(mime==="image/png"&&png) && !(mime==="image/webp"&&webp)) return json({message:"نوع فایل با محتوای واقعی تصویر مطابقت ندارد."},422);
    const fileName=String(d.file_name||"payment-receipt").replace(/[^a-zA-Z0-9._-]/g,"_").slice(0,100);
    const saved=await env.DB.prepare("INSERT INTO payment_receipts(order_id,payment_id,user_id,file_name,content_type,file_size,receipt_base64,status) VALUES(?,?,?,?,?,?,?,'pending_review')").bind(orderId,payment.id,user.id,fileName,mime,bytes.length,encoded).run();
    await env.DB.prepare("UPDATE payments SET gateway_payload_json=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(JSON.stringify({method:"manual_receipt",receipt_id:Number(saved.meta.last_row_id),file_name:fileName}),payment.id).run();
    await env.DB.prepare("INSERT INTO notifications(user_id,title,body,kind) VALUES(?,?,?,'order')").bind(user.id,"رسید پرداخت دریافت شد","رسید سفارش "+orderId+" برای بررسی مدیر ارسال شد.").run();
    return json({success:true,receipt:{id:Number(saved.meta.last_row_id),status:"pending_review",file_name:fileName,file_size:bytes.length},message:"رسید شما برای بررسی ارسال شد."},201);
  }
  if (receiptParts[1] === "customer" && receiptParts[2] === "orders" && receiptParts[4] === "receipt" && receiptParts.length === 6 && method === "GET") {
    const orderId=Number(receiptParts[3]),receiptId=Number(receiptParts[5]);
    const receipt=await env.DB.prepare("SELECT content_type,file_name,receipt_base64 FROM payment_receipts WHERE id=? AND order_id=? AND user_id=?").bind(receiptId,orderId,user.id).first();
    if (!receipt) return json({message:"رسید پیدا نشد."},404);
    const bytes=Uint8Array.from(atob(receipt.receipt_base64),ch=>ch.charCodeAt(0));
    return new Response(bytes,{headers:{"Content-Type":receipt.content_type,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
  }

  return null;
}


// Places a manual-receipt order. Pure order logic; the caller owns request validation
// and idempotency. Returns a Response (201 on success, 4xx on business rejection).
async function placeCustomerOrder(env, user, d) {
  const paymentMethod = String(d.payment_method || "manual_receipt");
  // (body moved verbatim from the route; see createCustomerOrderIdempotent)
    if (paymentMethod === "gateway") return json({ message: "درگاه پرداخت آنلاین هنوز پیکربندی نشده است. روش ارسال رسید را انتخاب کنید." }, 503);
    if (paymentMethod !== "manual_receipt") return json({ message: "روش پرداخت انتخاب‌شده معتبر نیست." }, 422);
    if (!Array.isArray(d.items) || !d.items.length || d.items.length > 30) return json({ message: "سبد خرید معتبر نیست." }, 422);
    const address = await env.DB.prepare("SELECT * FROM customer_addresses WHERE id=? AND user_id=?").bind(Number(d.address_id),user.id).first();
    if (!address) return json({ message: "ابتدا یک نشانی معتبر انتخاب کنید." }, 422);

    const prepared = [];
    let subtotal = 0;
    for (const line of d.items) {
      const slug = String(line.product_slug || line.slug || "").trim();
      const quantity = Number(line.quantity);
      if (!slug || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 20) return json({ message: "تعداد یا شناسه محصول معتبر نیست." }, 422);
      const product = await env.DB.prepare("SELECT id,name,slug,sku,price_toman,is_demo FROM products WHERE slug=? AND status='active' AND deleted_at IS NULL").bind(slug).first();
      if (!product || Number(product.is_demo || 0) === 1) return json({ message: "یکی از کالاهای سبد برای فروش واقعی فعال نیست." }, 409);
      const variantId = line.variant_id ? Number(line.variant_id) : null;
      let variant = null, variantDelta = 0;
      if (variantId) {
        variant = await env.DB.prepare("SELECT id,sku,name,price_delta_toman FROM product_variants WHERE id=? AND product_id=? AND is_active=1").bind(variantId,product.id).first();
        if (!variant) return json({ message: "تنوع انتخاب‌شده معتبر نیست." }, 409);
        variantDelta = Number(variant.price_delta_toman || 0);
      }
      const warrantyCode = line.warranty_code ? String(line.warranty_code) : null;
      let warranty = null, warrantyDelta = 0;
      if (warrantyCode) {
        warranty = await env.DB.prepare("SELECT code,label,months,price_delta_toman FROM product_warranties WHERE code=? AND product_id=? AND is_active=1").bind(warrantyCode,product.id).first();
        if (!warranty) return json({ message: "گارانتی انتخاب‌شده معتبر نیست." }, 409);
        warrantyDelta = Number(warranty.price_delta_toman || 0);
      }
      const inventory = variantId
        ? await env.DB.prepare("SELECT id,quantity,reserved_quantity FROM inventories WHERE product_id=? AND variant_id=? ORDER BY id LIMIT 1").bind(product.id,variantId).first()
        : await env.DB.prepare("SELECT id,quantity,reserved_quantity FROM inventories WHERE product_id=? AND variant_id IS NULL ORDER BY id LIMIT 1").bind(product.id).first();
      if (!inventory || Number(inventory.quantity) - Number(inventory.reserved_quantity) < quantity) return json({ message: "موجودی کافی برای یکی از کالاها وجود ندارد." }, 409);
      const unitPrice = Number(product.price_toman) + variantDelta + warrantyDelta;
      if (!Number.isSafeInteger(unitPrice) || unitPrice < 0) return json({ message: "قیمت کالا معتبر نیست." }, 409);
      subtotal += unitPrice * quantity;
      if (!Number.isSafeInteger(subtotal)) return json({ message: "جمع سبد از محدوده مجاز خارج است." }, 422);
      prepared.push({ product, variant, warranty, inventory, quantity, unitPrice });
    }

    let discount = 0, coupon = null;
    if (d.coupon_code) {
      coupon = await env.DB.prepare("SELECT * FROM coupons WHERE code=? COLLATE NOCASE AND is_active=1 AND (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>=?) AND (usage_limit IS NULL OR used_count<usage_limit)").bind(String(d.coupon_code).trim(),new Date().toISOString(),new Date().toISOString()).first();
      if (!coupon || subtotal < Number(coupon.minimum_order_toman)) return json({ message: "کد تخفیف معتبر نیست یا شرایط آن تکمیل نشده است." }, 422);
      discount = coupon.type === "percent" ? Math.floor(subtotal * Math.min(100,Number(coupon.value)) / 100) : Math.min(subtotal,Number(coupon.value));
    }
    const shipping = await env.DB.prepare("SELECT code,name,price_toman FROM shipping_methods WHERE code=? AND is_active=1").bind(String(d.shipping_method || "")).first();
    if (!shipping) return json({ message: "روش ارسال معتبر و فعال انتخاب نشده است. ابتدا یک روش ارسال از پنل فروشگاه پیکربندی کنید." }, 422);
    const shippingCost = Number(shipping.price_toman || 0);
    const total = subtotal - discount + shippingCost;
    if (!Number.isSafeInteger(total) || total < 0) return json({ message: "مبلغ سفارش معتبر نیست." }, 422);

    const orderNumber = "PCF-" + new Date().toISOString().replace(/[-:TZ.]/g,"").slice(0,14) + "-" + randomToken(3).toUpperCase();
    const createOrder = await env.DB.prepare("INSERT INTO orders(order_number,user_id,customer_name,customer_phone,email,status,subtotal_toman,discount_toman,shipping_toman,total_toman,shipping_snapshot_json,note) VALUES(?,?,?,?,?,'awaiting_payment',?,?,?,?,?,?)")
      .bind(orderNumber,user.id,address.receiver,address.phone,user.email,subtotal,discount,shippingCost,total,JSON.stringify({address,shipping_method:shipping || null}),String(d.note || "").slice(0,1000)).run();
    const orderId = Number(createOrder.meta.last_row_id);
    const statements = [];
    for (const item of prepared) {
      statements.push(env.DB.prepare("INSERT INTO order_items(order_id,product_id,variant_id,product_name,sku,quantity,unit_price_toman,line_total_toman,product_snapshot_json) VALUES(?,?,?,?,?,?,?,?,?)")
        .bind(orderId,item.product.id,item.variant?.id || null,item.product.name,item.variant?.sku || item.product.sku,item.quantity,item.unitPrice,item.unitPrice*item.quantity,JSON.stringify({slug:item.product.slug,variant:item.variant,warranty:item.warranty})));
      // The inventory CHECK constraint makes a racing over-reservation fail the D1 batch atomically.
      statements.push(env.DB.prepare("UPDATE inventories SET reserved_quantity=reserved_quantity+?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(item.quantity,item.inventory.id));
      statements.push(env.DB.prepare("INSERT INTO stock_movements(inventory_id,user_id,movement_type,quantity,reference_type,reference_id,note) VALUES(?,?,'reserve',?,'order',?,?)").bind(item.inventory.id,user.id,item.quantity,orderId,"Order reservation "+orderNumber));
    }
    statements.push(env.DB.prepare("INSERT INTO payments(order_id,gateway,transaction_id,status,amount_toman,gateway_payload_json) VALUES(?,'manual_receipt',NULL,'pending',?,?)").bind(orderId,total,JSON.stringify({method:"manual_receipt",reason:"Waiting for customer receipt"})));
    statements.push(env.DB.prepare("INSERT INTO order_status_history(order_id,user_id,from_status,to_status,note) VALUES(?,?,NULL,'awaiting_payment','Order created; awaiting manual receipt review')").bind(orderId,user.id));
    if (coupon) statements.push(env.DB.prepare("UPDATE coupons SET used_count=used_count+1 WHERE id=? AND (usage_limit IS NULL OR used_count<usage_limit)").bind(coupon.id));
    try {
      await env.DB.batch(statements);
    } catch (error) {
      console.warn("Order transaction rejected", String(error));
      // The order header was inserted before the atomic reservation batch; remove it if the batch rolls back.
      await env.DB.prepare("DELETE FROM orders WHERE id=? AND user_id=?").bind(orderId,user.id).run();
      return json({ message: "موجودی کالا در همین لحظه تغییر کرده است. سبد خرید را تازه‌سازی کنید." }, 409);
    }
    await env.DB.prepare("INSERT INTO notifications(user_id,title,body,kind) VALUES(?,?,?,'order')").bind(user.id,"سفارش شما ثبت شد","سفارش "+orderNumber+" ثبت شده و در انتظار پیکربندی درگاه پرداخت است.").run();
    return json({ order:{id:orderId,order_number:orderNumber,status:"awaiting_payment",subtotal_toman:subtotal,discount_toman:discount,shipping_toman:shippingCost,total_toman:total}, payment:{status:"pending",gateway:"manual_receipt",receipt_required:true,message:"سفارش ثبت شد؛ تصویر رسید پرداخت را بارگذاری کنید."} },201);
}

// Idempotency-Key handling for POST /customer/orders. The header is OPTIONAL: requests
// without it keep the original behaviour. With it, a retry with the same key and body
// returns the stored 201 response instead of creating a second order.
async function createCustomerOrderIdempotent(request, env, user, d) {
  const key = request.headers.get("Idempotency-Key");
  if (key === null) return placeCustomerOrder(env, user, d);
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(key)) return json({ message: "Idempotency-Key معتبر نیست." }, 422);
  const requestHash = await sha256Hex(JSON.stringify(d));
  const existing = await env.DB.prepare("SELECT request_hash,response_json FROM request_idempotency WHERE user_id=? AND idempotency_key=?").bind(user.id, key).first();
  if (existing) {
    if (existing.request_hash !== requestHash) return json({ message: "این Idempotency-Key قبلاً برای درخواست دیگری استفاده شده است." }, 422);
    if (existing.response_json === null) return json({ message: "درخواست قبلی با همین کلید هنوز در حال پردازش است." }, 409);
    return new Response(existing.response_json, { status: 201, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Idempotent-Replayed": "true" } });
  }
  try {
    // The UNIQUE(user_id, idempotency_key) constraint makes this claim race-safe.
    await env.DB.prepare("INSERT INTO request_idempotency(user_id,idempotency_key,request_hash,response_json) VALUES(?,?,?,NULL)").bind(user.id, key, requestHash).run();
  } catch {
    return json({ message: "درخواست قبلی با همین کلید هنوز در حال پردازش است." }, 409);
  }
  // If placeCustomerOrder throws after committing, the claim is intentionally kept so a
  // retry cannot create a duplicate order. Only definitive rejections release the claim.
  const response = await placeCustomerOrder(env, user, d);
  if (response.status === 201) {
    const body = await response.clone().text();
    await env.DB.prepare("UPDATE request_idempotency SET response_json=? WHERE user_id=? AND idempotency_key=?").bind(body, user.id, key).run();
  } else {
    await env.DB.prepare("DELETE FROM request_idempotency WHERE user_id=? AND idempotency_key=? AND response_json IS NULL").bind(user.id, key).run();
  }
  return response;
}

async function sha256Hex(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, "0")).join("");
}

async function adminExtraRoutes(request, env, path, url, ctx) {
  const method=request.method;
  if (path === "/admin/bootstrap" && method === "POST") {
    // The storefront protects this same-origin API path with Cloudflare Access.
    // When the request reaches this Worker through a service binding, verify the
    // forwarded Access JWT cryptographically instead of relying on ctx.access,
    // which belongs to the front-door Worker invocation.
    if (request.headers.get("Origin") !== "https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev") {
      return json({ message: "مبدأ درخواست برای راه‌اندازی مالک مجاز نیست." }, 403);
    }
    const identity = await ownerAccessIdentity(request, ctx);
    if (!identity) {
      return json({ message: "نشست امن Cloudflare Access معتبر نیست یا منقضی شده است. صفحه راه‌اندازی را تازه‌سازی و دوباره وارد شوید." }, 403);
    }
    const authenticatedEmail = String(identity.email || "").trim().toLowerCase();
    if (authenticatedEmail !== OWNER_SETUP_EMAIL) {
      return json({ message: "این حساب اجازه راه‌اندازی مالک PC FASTER را ندارد." }, 403);
    }

    const data = await bodyJson(request);
    const name = String(data.name || "").trim();
    const email = String(data.email || "").trim().toLowerCase();
    const password = String(data.password || "");
    if (name.length < 2 || email !== authenticatedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 16 || password.length > 200) {
      return json({ message: "نام معتبر، ایمیل حساب احراز هویت‌شده مالک و رمز عبور حداقل ۱۶ کاراکتری الزامی است." }, 422);
    }

    const role = await env.DB.prepare("SELECT id FROM roles WHERE slug='super-admin' LIMIT 1").first();
    if (!role) return json({ message: "نقش Super Admin در دیتابیس وجود ندارد. ابتدا مهاجرت‌های دیتابیس را بررسی کنید." }, 500);

    const salt = randomToken(16), iterations = 210000;
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: Uint8Array.from(salt.match(/.{2}/g), x => parseInt(x,16)), iterations, hash: "SHA-256" }, key, 256);
    const hash = Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2,"0")).join("");
    const passwordHash = "pbkdf2$" + iterations + "$" + salt + "$" + hash;
    const claim = "claim:" + randomToken(32);

    // D1 batch is a single transaction. The unique store_settings key is claimed
    // with one conditional INSERT; concurrent requests cannot both become owner.
    let results;
    try {
      results = await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO store_settings(key,value_json,is_public) " +
          "SELECT 'admin_bootstrap_used',?,0 " +
          "WHERE NOT EXISTS (SELECT 1 FROM store_settings WHERE key='admin_bootstrap_used') " +
          "AND NOT EXISTS (SELECT 1 FROM users u JOIN role_user ru ON ru.user_id=u.id JOIN roles r ON r.id=ru.role_id WHERE r.slug='super-admin' AND u.deleted_at IS NULL) " +
          "AND NOT EXISTS (SELECT 1 FROM users WHERE email=? COLLATE NOCASE) " +
          "ON CONFLICT(key) DO NOTHING"
        ).bind(claim,email),
        env.DB.prepare(
          "INSERT INTO users(name,email,password_hash,is_active) " +
          "SELECT ?,?,?,1 WHERE EXISTS (SELECT 1 FROM store_settings WHERE key='admin_bootstrap_used' AND value_json=?)"
        ).bind(name,email,passwordHash,claim),
        env.DB.prepare(
          "INSERT INTO role_user(role_id,user_id) " +
          "SELECT r.id,u.id FROM roles r JOIN users u ON u.email=? COLLATE NOCASE " +
          "WHERE r.slug='super-admin' AND EXISTS (SELECT 1 FROM store_settings WHERE key='admin_bootstrap_used' AND value_json=?) " +
          "ON CONFLICT(role_id,user_id) DO NOTHING"
        ).bind(email,claim),
        env.DB.prepare(
          "UPDATE store_settings SET value_json='true',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') " +
          "WHERE key='admin_bootstrap_used' AND value_json=? " +
          "AND EXISTS (SELECT 1 FROM users u JOIN role_user ru ON ru.user_id=u.id JOIN roles r ON r.id=ru.role_id WHERE u.email=? COLLATE NOCASE AND r.slug='super-admin')"
        ).bind(claim,email)
      ]);
    } catch (error) {
      console.error(JSON.stringify({ service:"pc-faster-store-api", action:"admin.bootstrap", error:String(error) }));
      const existing = await env.DB.prepare("SELECT id FROM users WHERE email=? COLLATE NOCASE").bind(email).first().catch(()=>null);
      if (existing) return json({ message: "این ایمیل از قبل در دیتابیس ثبت شده است." }, 409);
      return json({ message: "ایجاد حساب مالک کامل نشد؛ هیچ اطلاعات ناقصی نباید ثبت شده باشد. دوباره تلاش کنید." }, 500);
    }

    if (Number(results?.[0]?.meta?.changes || 0) !== 1) {
      const existing = await env.DB.prepare("SELECT id FROM users WHERE email=? COLLATE NOCASE").bind(email).first();
      if (existing) return json({ message: "این ایمیل از قبل در دیتابیس ثبت شده است." }, 409);
      return json({ message: "راه‌اندازی مالک قبلاً انجام شده یا درخواست دیگری زودتر آن را ثبت کرده است." }, 409);
    }

    const created = await env.DB.prepare("SELECT id,name,email FROM users WHERE email=? COLLATE NOCASE LIMIT 1").bind(email).first();
    if (!created || Number(results?.[2]?.meta?.changes || 0) !== 1 || Number(results?.[3]?.meta?.changes || 0) !== 1) {
      console.error(JSON.stringify({ service:"pc-faster-store-api", action:"admin.bootstrap", reason:"atomic_batch_invariant_failed" }));
      return json({ message: "ثبت نقش Super Admin کامل نشد. برای جلوگیری از دسترسی ناقص، ورود را انجام ندهید و با پشتیبانی فنی تماس بگیرید." }, 500);
    }

    try {
      await audit(env,Number(created.id),"admin.bootstrap_completed","user",Number(created.id),request,null,{email});
    } catch (error) {
      // The owner account and permanent bootstrap lock are already committed.
      // An audit transport failure must not make the browser retry account creation.
      console.error(JSON.stringify({ service:"pc-faster-store-api", action:"admin.bootstrap_audit", error:String(error) }));
    }
    return json({
      success:true,
      user:{id:Number(created.id),name:created.name,email:created.email,role:"super-admin"},
      message:"حساب مالک با نقش Super Admin ایجاد شد. راه‌اندازی اولیه برای همیشه قفل شد."
    },201);
  }
  const gateFor=permission=>requirePermission(request,env,permission);
  const requireCsrf=async()=>await csrf(request,env);
  let gate,match,body;

  if (path === "/admin/brands" || /^\/admin\/brands\/\d+$/.test(path)) {
    gate=await gateFor("brands.manage"); if(gate.error)return gate.error;
    const id=Number((path.match(/\/(\d+)$/)||[])[1]||0);
    if(method==="GET"&&!id){
      const q=String(url.searchParams.get("q")||"").trim();
      const rows=await env.DB.prepare("SELECT id,name,slug,logo_path,is_active,created_at FROM brands WHERE (?='' OR name LIKE ? OR slug LIKE ?) ORDER BY name LIMIT 200").bind(q,q?"%"+q+"%":"",q?"%"+q+"%":"").all();
      return json({data:rows.results||[]});
    }
    if(method==="POST"||method==="PUT"){
      if(!await requireCsrf())return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      body=await bodyJson(request);const name=String(body.name||"").trim(),slug=String(body.slug||"").trim();
      if(name.length<2||!/^[a-z0-9_-]{2,160}$/i.test(slug))return json({message:"نام و شناسه برند معتبر الزامی است."},422);
      const values=[name,slug,body.logo_path||null,body.is_active===false?0:1];
      if(method==="POST"){
        const r=await env.DB.prepare("INSERT INTO brands(name,slug,logo_path,is_active) VALUES(?,?,?,?)").bind(...values).run();
        await audit(env,gate.user.id,"brand.created","brand",r.meta.last_row_id,request,null,body);
        return json({id:r.meta.last_row_id,name,slug,logo_path:values[2],is_active:values[3]},201);
      }
      const before=await env.DB.prepare("SELECT * FROM brands WHERE id=?").bind(id).first();if(!before)return json({message:"برند پیدا نشد."},404);
      await env.DB.prepare("UPDATE brands SET name=?,slug=?,logo_path=?,is_active=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(...values,id).run();
      await audit(env,gate.user.id,"brand.updated","brand",id,request,before,body);
      return json({id,...body});
    }
    if(method==="DELETE"&&id){
      if(!await requireCsrf())return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      const used=await env.DB.prepare("SELECT COUNT(*) AS total FROM products WHERE brand_id=?").bind(id).first();
      if(Number(used?.total||0)>0)return json({message:"این برند به محصول متصل است و قابل حذف نیست."},409);
      const before=await env.DB.prepare("SELECT * FROM brands WHERE id=?").bind(id).first();if(!before)return json({message:"برند پیدا نشد."},404);
      await env.DB.prepare("DELETE FROM brands WHERE id=?").bind(id).run();
      await audit(env,gate.user.id,"brand.deleted","brand",id,request,before,null);
      return new Response(null,{status:204});
    }
  }

  if(path==="/admin/orders"||/^\/admin\/orders\/\d+(?:\/status)?$/.test(path)){
    gate=await gateFor("orders.manage");if(gate.error)return gate.error;
    match=path.match(/^\/admin\/orders\/(\d+)(?:\/(status))?$/);const id=Number(match?.[1]||0);
    if(method==="GET"&&!id){
      const page=Math.max(1,Number(url.searchParams.get("page")||1)),per=Math.min(100,Math.max(1,Number(url.searchParams.get("per_page")||20))),offset=(page-1)*per;
      const status=String(url.searchParams.get("status")||""),q=String(url.searchParams.get("q")||"").trim();
      const clauses=[],params=[];if(status){clauses.push("status=?");params.push(status);}if(q){clauses.push("(order_number LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ?)");params.push("%"+q+"%","%"+q+"%","%"+q+"%");}
      const where=clauses.length?"WHERE "+clauses.join(" AND "):"";
      const count=await env.DB.prepare("SELECT COUNT(*) AS total FROM orders "+where).bind(...params).first();
      const rows=await env.DB.prepare("SELECT id,order_number,user_id,customer_name,customer_phone,status,subtotal_toman,discount_toman,shipping_toman,total_toman,created_at FROM orders "+where+" ORDER BY created_at DESC LIMIT ? OFFSET ?").bind(...params,per,offset).all();
      const total=Number(count?.total||0);return json({data:rows.results||[],current_page:page,last_page:Math.max(1,Math.ceil(total/per)),per_page:per,total,from:total?offset+1:null,to:total?Math.min(offset+per,total):null});
    }
    if(id&&method==="GET"){
      const order=await env.DB.prepare("SELECT * FROM orders WHERE id=?").bind(id).first();if(!order)return json({message:"سفارش پیدا نشد."},404);
      const [items,history,payments]=await Promise.all([
        env.DB.prepare("SELECT * FROM order_items WHERE order_id=? ORDER BY id").bind(id).all(),
        env.DB.prepare("SELECT * FROM order_status_history WHERE order_id=? ORDER BY id").bind(id).all(),
        env.DB.prepare("SELECT id,gateway,transaction_id,status,amount_toman,gateway_payload_json,created_at FROM payments WHERE order_id=? ORDER BY id DESC").bind(id).all()
      ]);
      return json({order,items:items.results||[],history:history.results||[],payments:payments.results||[]});
    }
    if(id&&match?.[2]&&method==="PATCH"){
      if(!await requireCsrf())return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      body=await bodyJson(request);
      const allowed=["awaiting_payment","paid","processing","shipped","delivered","cancelled","refunded"];
      if(!allowed.includes(body.status))return json({message:"وضعیت سفارش معتبر نیست."},422);
      const before=await env.DB.prepare("SELECT status FROM orders WHERE id=?").bind(id).first();if(!before)return json({message:"سفارش پیدا نشد."},404);
      if(["cancelled","refunded"].includes(before.status))return json({message:"سفارش نهایی شده است."},409);
      if(body.status==="paid"){
        const payment=await env.DB.prepare("SELECT id,status,gateway FROM payments WHERE order_id=? ORDER BY id DESC LIMIT 1").bind(id).first();
        if(!payment||payment.gateway==="not-configured"||payment.status!=="successful")return json({message:"بدون تأیید تراکنش معتبر درگاه، سفارش قابل علامت‌گذاری به‌عنوان پرداخت‌شده نیست."},409);
      }
      await env.DB.batch([
        env.DB.prepare("UPDATE orders SET status=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(body.status,id),
        env.DB.prepare("INSERT INTO order_status_history(order_id,user_id,from_status,to_status,note) VALUES(?,?,?,?,?)").bind(id,gate.user.id,before.status,body.status,String(body.note||"").slice(0,500))
      ]);
      await audit(env,gate.user.id,"order.status_changed","order",id,request,before,body);
      return json({success:true,status:body.status});
    }
  }

  if(path==="/admin/inventory"||/^\/admin\/inventory\/\d+$/.test(path)){
    gate=await gateFor("inventory.manage");if(gate.error)return gate.error;
    const id=Number((path.match(/\/(\d+)$/)||[])[1]||0);
    if(method==="GET"&&!id){
      const page=Math.max(1,Number(url.searchParams.get("page")||1)),per=Math.min(100,Math.max(1,Number(url.searchParams.get("per_page")||30))),offset=(page-1)*per,q=String(url.searchParams.get("q")||"").trim();
      const rows=await env.DB.prepare("SELECT i.id,i.product_id,i.variant_id,i.quantity,i.reserved_quantity,i.low_stock_threshold,p.name AS product_name,p.sku,p.slug,w.name AS warehouse_name FROM inventories i JOIN products p ON p.id=i.product_id JOIN warehouses w ON w.id=i.warehouse_id WHERE (?='' OR p.name LIKE ? OR p.sku LIKE ?) ORDER BY p.name LIMIT ? OFFSET ?").bind(q,q?"%"+q+"%":"",q?"%"+q+"%":"",per,offset).all();
      const count=await env.DB.prepare("SELECT COUNT(*) AS total FROM inventories i JOIN products p ON p.id=i.product_id WHERE (?='' OR p.name LIKE ? OR p.sku LIKE ?)").bind(q,q?"%"+q+"%":"",q?"%"+q+"%":"").first();
      const total=Number(count?.total||0);return json({data:rows.results||[],current_page:page,last_page:Math.max(1,Math.ceil(total/per)),per_page:per,total,from:total?offset+1:null,to:total?Math.min(offset+per,total):null});
    }
    if(id&&method==="PATCH"){
      if(!await requireCsrf())return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      body=await bodyJson(request);const quantity=Number(body.quantity);
      if(!Number.isSafeInteger(quantity)||quantity<0)return json({message:"موجودی باید عدد صحیح نامنفی باشد."},422);
      const before=await env.DB.prepare("SELECT * FROM inventories WHERE id=?").bind(id).first();if(!before)return json({message:"ردیف موجودی پیدا نشد."},404);
      if(quantity<Number(before.reserved_quantity))return json({message:"موجودی جدید از مقدار رزروشده کمتر است."},409);
      const delta=quantity-Number(before.quantity);
      await env.DB.batch([
        env.DB.prepare("UPDATE inventories SET quantity=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(quantity,id),
        env.DB.prepare("INSERT INTO stock_movements(inventory_id,user_id,movement_type,quantity,note) VALUES(?,?,'adjustment',?,?)").bind(id,gate.user.id,delta,String(body.note||"Manual inventory adjustment").slice(0,500))
      ]);
      await audit(env,gate.user.id,"inventory.adjusted","inventory",id,request,before,{quantity});
      return json({success:true,quantity});
    }
  }

  if(path==="/admin/customers"||/^\/admin\/customers\/\d+$/.test(path)){
    gate=await gateFor("customers.manage");if(gate.error)return gate.error;
    const id=Number((path.match(/\/(\d+)$/)||[])[1]||0);
    
    if(!id&&method==="POST"){
      if(!await requireCsrf())return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      body=await bodyJson(request);
      const name=String(body.name||"").trim(),email=String(body.email||"").trim().toLowerCase(),password=String(body.password||"");
      if(name.length<2||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<10||password.length>200)return json({message:"نام، ایمیل معتبر و رمز حداقل ۱۰ کاراکتری الزامی است."},422);
      const exists=await env.DB.prepare("SELECT id FROM users WHERE email=? COLLATE NOCASE").bind(email).first();
      if(exists)return json({message:"این ایمیل قبلاً ثبت شده است."},409);
      const salt=randomToken(16),iterations=150000;
      const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
      const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:Uint8Array.from(salt.match(/.{2}/g),x=>parseInt(x,16)),iterations,hash:"SHA-256"},key,256);
      const hash=Array.from(new Uint8Array(bits),b=>b.toString(16).padStart(2,"0")).join("");
      const inserted=await env.DB.prepare("INSERT INTO users(name,email,password_hash,is_active,phone) VALUES(?,?,?,1,?)").bind(name,email,"pbkdf2$"+iterations+"$"+salt+"$"+hash,String(body.phone||"").trim()||null).run();
      await env.DB.prepare("INSERT INTO customer_profiles(user_id,first_name) VALUES(?,?)").bind(inserted.meta.last_row_id,name).run();
      await audit(env,gate.user.id,"customer.created","user",inserted.meta.last_row_id,request,null,{name,email});
      return json({id:inserted.meta.last_row_id,name,email,phone:String(body.phone||"").trim()||null},201);
    }

    if(method==="GET"&&!id){
      const page=Math.max(1,Number(url.searchParams.get("page")||1)),per=Math.min(100,Math.max(1,Number(url.searchParams.get("per_page")||20))),offset=(page-1)*per,q=String(url.searchParams.get("q")||"").trim();
      const rows=await env.DB.prepare("SELECT u.id,u.name,u.email,u.phone,u.is_active,u.created_at,(SELECT COUNT(*) FROM orders o WHERE o.user_id=u.id) AS orders_count,(SELECT COALESCE(SUM(o.total_toman),0) FROM orders o WHERE o.user_id=u.id AND o.status IN ('paid','processing','shipped','delivered')) AS paid_total_toman FROM users u WHERE u.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM role_user ru WHERE ru.user_id=u.id) AND (?='' OR u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?) ORDER BY u.created_at DESC LIMIT ? OFFSET ?").bind(q,q?"%"+q+"%":"",q?"%"+q+"%":"",q?"%"+q+"%":"",per,offset).all();
      const count=await env.DB.prepare("SELECT COUNT(*) AS total FROM users u WHERE deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM role_user ru WHERE ru.user_id=u.id) AND (?='' OR name LIKE ? OR email LIKE ? OR phone LIKE ?)").bind(q,q?"%"+q+"%":"",q?"%"+q+"%":"",q?"%"+q+"%":"").first();
      const total=Number(count?.total||0);return json({data:rows.results||[],current_page:page,last_page:Math.max(1,Math.ceil(total/per)),per_page:per,total,from:total?offset+1:null,to:total?Math.min(offset+per,total):null});
    }
    if(id&&method==="GET"){
      const customer=await env.DB.prepare("SELECT u.id,u.name,u.email,u.phone,u.is_active,u.created_at,p.first_name,p.last_name,p.birth_date,p.marketing_opt_in FROM users u LEFT JOIN customer_profiles p ON p.user_id=u.id WHERE u.id=? AND u.deleted_at IS NULL").bind(id).first();if(!customer)return json({message:"مشتری پیدا نشد."},404);
      const [addresses,orders]=await Promise.all([env.DB.prepare("SELECT * FROM customer_addresses WHERE user_id=? ORDER BY id DESC").bind(id).all(),env.DB.prepare("SELECT id,order_number,status,total_toman,created_at FROM orders WHERE user_id=? ORDER BY id DESC LIMIT 20").bind(id).all()]);
      return json({customer,addresses:addresses.results||[],orders:orders.results||[]});
    }
    if(id&&method==="PATCH"){
      if(!await requireCsrf())return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      body=await bodyJson(request);const before=await env.DB.prepare("SELECT id,is_active FROM users WHERE id=? AND deleted_at IS NULL").bind(id).first();if(!before)return json({message:"مشتری پیدا نشد."},404);
      if(id===gate.user.id&&body.is_active===false)return json({message:"نمی‌توانید حساب مدیر فعلی را غیرفعال کنید."},409);
      if(body.is_active!==undefined)await env.DB.prepare("UPDATE users SET is_active=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(body.is_active?1:0,id).run();
      await audit(env,gate.user.id,"customer.updated","user",id,request,before,body);
      return json({success:true});
    }
  }

  if(path==="/admin/reviews"||/^\/admin\/reviews\/\d+$/.test(path)){
    gate=await gateFor("reviews.manage");if(gate.error)return gate.error;
    const id=Number((path.match(/\/(\d+)$/)||[])[1]||0);
    if(method==="GET"&&!id){
      const status=String(url.searchParams.get("status")||"");
      const rows=await env.DB.prepare("SELECT r.*,p.name AS product_name,u.name AS customer_name FROM reviews r JOIN products p ON p.id=r.product_id LEFT JOIN users u ON u.id=r.user_id WHERE (?='' OR r.status=?) ORDER BY r.created_at DESC LIMIT 200").bind(status,status).all();
      return json({data:rows.results||[]});
    }
    if(id&&method==="PATCH"){
      if(!await requireCsrf())return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      body=await bodyJson(request);if(!["approved","rejected","pending"].includes(body.status))return json({message:"وضعیت دیدگاه معتبر نیست."},422);
      const before=await env.DB.prepare("SELECT status FROM reviews WHERE id=?").bind(id).first();if(!before)return json({message:"دیدگاه پیدا نشد."},404);
      await env.DB.prepare("UPDATE reviews SET status=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(body.status,id).run();
      await audit(env,gate.user.id,"review.moderated","review",id,request,before,body);
      return json({success:true,status:body.status});
    }
  }

  if(path==="/admin/coupons"||/^\/admin\/coupons\/\d+$/.test(path)){
    gate=await gateFor("discounts.manage");if(gate.error)return gate.error;
    const id=Number((path.match(/\/(\d+)$/)||[])[1]||0);
    if(method==="GET"&&!id){const rows=await env.DB.prepare("SELECT * FROM coupons ORDER BY created_at DESC LIMIT 200").all();return json({data:rows.results||[]});}
    if(method==="POST"||method==="PUT"){
      if(!await requireCsrf())return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      body=await bodyJson(request);
      const code=String(body.code||"").trim().toUpperCase(),type=body.type==="percent"?"percent":"fixed",value=Number(body.value);
      if(!/^[A-Z0-9_-]{3,80}$/.test(code)||!Number.isSafeInteger(value)||value<0||(type==="percent"&&value>100))return json({message:"کد تخفیف یا مقدار آن معتبر نیست."},422);
      const fields=[code,type,value,Math.max(0,Number(body.minimum_order_toman||0)),body.starts_at||null,body.ends_at||null,body.usage_limit?Number(body.usage_limit):null,body.is_active===false?0:1];
      if(method==="POST"){
        const r=await env.DB.prepare("INSERT INTO coupons(code,type,value,minimum_order_toman,starts_at,ends_at,usage_limit,is_active) VALUES(?,?,?,?,?,?,?,?)").bind(...fields).run();
        await audit(env,gate.user.id,"coupon.created","coupon",r.meta.last_row_id,request,null,body);
        return json({id:r.meta.last_row_id,code,type,value,is_active:fields[7]},201);
      }
      const before=await env.DB.prepare("SELECT * FROM coupons WHERE id=?").bind(id).first();if(!before)return json({message:"کد تخفیف پیدا نشد."},404);
      await env.DB.prepare("UPDATE coupons SET code=?,type=?,value=?,minimum_order_toman=?,starts_at=?,ends_at=?,usage_limit=?,is_active=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(...fields,id).run();
      await audit(env,gate.user.id,"coupon.updated","coupon",id,request,before,body);
      return json({success:true});
    }
    if(id&&method==="DELETE"){
      if(!await requireCsrf())return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      const before=await env.DB.prepare("SELECT * FROM coupons WHERE id=?").bind(id).first();if(!before)return json({message:"کد تخفیف پیدا نشد."},404);
      await env.DB.prepare("UPDATE coupons SET is_active=0,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(id).run();
      await audit(env,gate.user.id,"coupon.deactivated","coupon",id,request,before,{is_active:false});
      return new Response(null,{status:204});
    }
  }

  if(path==="/admin/banners"||/^\/admin\/banners\/\d+$/.test(path)||path==="/admin/content/pages"||/^\/admin\/content\/pages\/\d+$/.test(path)){
    gate=await gateFor("content.manage");if(gate.error)return gate.error;
    const isBanner=path.includes("/banners"),id=Number((path.match(/\/(\d+)$/)||[])[1]||0),table=isBanner?"banners":"content_pages";
    if(method==="GET"&&!id){const rows=await env.DB.prepare("SELECT * FROM "+table+" ORDER BY "+(isBanner?"sort_order":"updated_at DESC")+" LIMIT 200").all();return json({data:rows.results||[]});}
    if(method==="POST"||method==="PUT"){
      if(!await requireCsrf())return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      body=await bodyJson(request);
      if(isBanner){
        const title=String(body.title||"").trim(),slot=String(body.slot||"home").trim();if(!title)return json({message:"عنوان بنر الزامی است."},422);
        const values=[slot,title,body.description||null,body.image_path||null,body.href||null,body.action_label||null,body.is_active===false?0:1,body.starts_at||null,body.ends_at||null,Number(body.sort_order||0)];
        if(method==="POST"){const r=await env.DB.prepare("INSERT INTO banners(slot,title,description,image_path,href,action_label,is_active,starts_at,ends_at,sort_order) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(...values).run();await audit(env,gate.user.id,"banner.created","banner",r.meta.last_row_id,request,null,body);return json({id:r.meta.last_row_id,...body},201);}
        const before=await env.DB.prepare("SELECT * FROM banners WHERE id=?").bind(id).first();if(!before)return json({message:"بنر پیدا نشد."},404);
        await env.DB.prepare("UPDATE banners SET slot=?,title=?,description=?,image_path=?,href=?,action_label=?,is_active=?,starts_at=?,ends_at=?,sort_order=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(...values,id).run();await audit(env,gate.user.id,"banner.updated","banner",id,request,before,body);return json({success:true});
      }
      const title=String(body.title||"").trim(),slug=String(body.slug||"").trim();if(!title||!/^[a-z0-9-]{2,180}$/.test(slug))return json({message:"عنوان و شناسه صفحه معتبر الزامی است."},422);
      const values=[title,slug,String(body.body||""),body.status==="published"?"published":"draft",body.meta_title||null,body.meta_description||null,body.status==="published"?new Date().toISOString():null];
      if(method==="POST"){const r=await env.DB.prepare("INSERT INTO content_pages(title,slug,body,status,meta_title,meta_description,published_at) VALUES(?,?,?,?,?,?,?)").bind(...values).run();await audit(env,gate.user.id,"content.created","content_page",r.meta.last_row_id,request,null,body);return json({id:r.meta.last_row_id,...body},201);}
      const before=await env.DB.prepare("SELECT * FROM content_pages WHERE id=?").bind(id).first();if(!before)return json({message:"صفحه پیدا نشد."},404);
      await env.DB.prepare("UPDATE content_pages SET title=?,slug=?,body=?,status=?,meta_title=?,meta_description=?,published_at=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(...values,id).run();await audit(env,gate.user.id,"content.updated","content_page",id,request,before,body);return json({success:true});
    }
    if(id&&method==="DELETE"){
      if(!await requireCsrf())return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      const before=await env.DB.prepare("SELECT * FROM "+table+" WHERE id=?").bind(id).first();if(!before)return json({message:"مورد پیدا نشد."},404);
      if(isBanner)await env.DB.prepare("UPDATE banners SET is_active=0,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(id).run();
      else await env.DB.prepare("UPDATE content_pages SET status='archived',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(id).run();
      await audit(env,gate.user.id,isBanner?"banner.deactivated":"content.archived",table,id,request,before,null);
      return new Response(null,{status:204});
    }
  }

  if(path==="/admin/admins"||/^\/admin\/admins\/\d+\/roles$/.test(path)){
    gate=await gateFor("admins.manage");if(gate.error)return gate.error;
    
    if(path==="/admin/admins"&&method==="POST"){
      if(!await requireCsrf())return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      body=await bodyJson(request);
      const name=String(body.name||"").trim(),email=String(body.email||"").trim().toLowerCase(),password=String(body.password||"");
      const rolesRequested=Array.isArray(body.roles)?[...new Set(body.roles)]:[];
      if(name.length<2||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<16||password.length>200||!rolesRequested.length||rolesRequested.length>5)return json({message:"نام، ایمیل معتبر، رمز حداقل ۱۶ کاراکتری و نقش الزامی است."},422);
      const actorIsOwner=Array.isArray(gate.user.roles)&&gate.user.roles.some(r=>r.slug==="super-admin");
      if(rolesRequested.includes("super-admin")&&!actorIsOwner)return json({message:"فقط مالک اصلی می‌تواند نقش Super Admin اختصاص دهد."},403);
      const allowedRoles=["catalog-manager","order-manager","inventory-manager","content-manager","super-admin"];
      if(rolesRequested.some(role=>!allowedRoles.includes(role)))return json({message:"نقش انتخاب‌شده مجاز نیست."},422);
      const exists=await env.DB.prepare("SELECT id FROM users WHERE email=? COLLATE NOCASE").bind(email).first();
      if(exists)return json({message:"این ایمیل قبلاً ثبت شده است."},409);
      const roleRows=await env.DB.prepare("SELECT id,slug FROM roles WHERE slug IN ("+rolesRequested.map(()=>"?").join(",")+")").bind(...rolesRequested).all();
      if((roleRows.results||[]).length!==rolesRequested.length)return json({message:"یکی از نقش‌های انتخاب‌شده در دیتابیس وجود ندارد."},422);
      const salt=randomToken(16),iterations=150000;
      const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
      const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:Uint8Array.from(salt.match(/.{2}/g),x=>parseInt(x,16)),iterations,hash:"SHA-256"},key,256);
      const hash=Array.from(new Uint8Array(bits),b=>b.toString(16).padStart(2,"0")).join("");
      const inserted=await env.DB.prepare("INSERT INTO users(name,email,password_hash,is_active,phone) VALUES(?,?,?,1,?)").bind(name,email,"pbkdf2$"+iterations+"$"+salt+"$"+hash,String(body.phone||"").trim()||null).run();
      await env.DB.batch((roleRows.results||[]).map(role=>env.DB.prepare("INSERT INTO role_user(role_id,user_id) VALUES(?,?)").bind(role.id,inserted.meta.last_row_id)));
      await audit(env,gate.user.id,"admin.created","user",inserted.meta.last_row_id,request,null,{name,email,roles:rolesRequested});
      return json({id:inserted.meta.last_row_id,name,email,phone:String(body.phone||"").trim()||null,roles:roleRows.results||[]},201);
    }

    if(path==="/admin/admins"&&method==="GET"){
      const rows=await env.DB.prepare("SELECT u.id,u.name,u.email,u.phone,u.is_active,u.created_at,(SELECT json_group_array(json_object('id',r.id,'name',r.name,'slug',r.slug)) FROM role_user ru JOIN roles r ON r.id=ru.role_id WHERE ru.user_id=u.id) AS roles_json FROM users u WHERE u.deleted_at IS NULL ORDER BY u.created_at DESC LIMIT 200").all();
      return json({data:(rows.results||[]).map(x=>({...x,roles:parseJson(x.roles_json,[])}))});
    }
    const m=path.match(/^\/admin\/admins\/(\d+)\/roles$/);
    if(m&&method==="PUT"){
      if(!await requireCsrf())return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      body=await bodyJson(request);if(!Array.isArray(body.roles)||body.roles.length>20)return json({message:"فهرست نقش‌ها معتبر نیست."},422);
      const target=Number(m[1]);if(target===gate.user.id&&!body.roles.includes("super-admin"))return json({message:"نمی‌توانید نقش مدیر فعلی را حذف کنید."},409);
      const roles=body.roles.length?await env.DB.prepare("SELECT id,slug FROM roles WHERE slug IN ("+body.roles.map(()=>"?").join(",")+")").bind(...body.roles).all():{results:[]};
      if((roles.results||[]).length!==new Set(body.roles).size)return json({message:"یکی از نقش‌های انتخاب‌شده وجود ندارد."},422);
      const statements=[env.DB.prepare("DELETE FROM role_user WHERE user_id=?").bind(target),...(roles.results||[]).map(r=>env.DB.prepare("INSERT INTO role_user(role_id,user_id) VALUES(?,?)").bind(r.id,target))];
      await env.DB.batch(statements);await audit(env,gate.user.id,"admin.roles_updated","user",target,request,null,body);
      return json({success:true});
    }
  }

  if(path==="/admin/roles"&&method==="GET"){
    gate=await gateFor("roles.manage");if(gate.error)return gate.error;
    const roles=await env.DB.prepare("SELECT r.id,r.name,r.slug,r.description,(SELECT json_group_array(p.slug) FROM permission_role pr JOIN permissions p ON p.id=pr.permission_id WHERE pr.role_id=r.id) AS permissions_json FROM roles r ORDER BY r.id").all();
    const permissions=await env.DB.prepare("SELECT * FROM permissions ORDER BY module,slug").all();
    return json({roles:(roles.results||[]).map(r=>({...r,permissions:parseJson(r.permissions_json,[])})),permissions:permissions.results||[]});
  }
  if(path==="/admin/roles"&&method==="PUT"){
    gate=await gateFor("roles.manage");if(gate.error)return gate.error;
    if(!await requireCsrf())return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
    body=await bodyJson(request);const id=Number(body.id),slugs=Array.isArray(body.permissions)?body.permissions:[];
    if(!Number.isInteger(id)||slugs.length>100)return json({message:"شناسه نقش یا مجوزها معتبر نیست."},422);
    const role=await env.DB.prepare("SELECT id,slug FROM roles WHERE id=?").bind(id).first();if(!role)return json({message:"نقش پیدا نشد."},404);
    const perms=slugs.length?await env.DB.prepare("SELECT id,slug FROM permissions WHERE slug IN ("+slugs.map(()=>"?").join(",")+")").bind(...slugs).all():{results:[]};
    if((perms.results||[]).length!==new Set(slugs).size)return json({message:"یک یا چند مجوز ناشناخته است."},422);
    if(role.slug==="super-admin"&&perms.results.length!==await env.DB.prepare("SELECT COUNT(*) AS total FROM permissions").first().then(x=>Number(x.total)))return json({message:"نقش Super Admin نباید بخشی از مجوزهای سیستمی را از دست بدهد."},409);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM permission_role WHERE role_id=?").bind(id),
      ...(perms.results||[]).map(p=>env.DB.prepare("INSERT INTO permission_role(permission_id,role_id) VALUES(?,?)").bind(p.id,id))
    ]);
    await audit(env,gate.user.id,"role.permissions_updated","role",id,request,null,body);
    return json({success:true});
  }

  if(path==="/admin/reports/summary"&&method==="GET"){
    gate=await gateFor("reports.view");if(gate.error)return gate.error;
    const [orders,customers,products,stock,revenue]=await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS total FROM orders").first(),
      env.DB.prepare("SELECT COUNT(*) AS total FROM users WHERE deleted_at IS NULL").first(),
      env.DB.prepare("SELECT COUNT(*) AS total FROM products WHERE deleted_at IS NULL").first(),
      env.DB.prepare("SELECT COUNT(*) AS total FROM inventories WHERE quantity-reserved_quantity<=low_stock_threshold").first(),
      env.DB.prepare("SELECT COALESCE(SUM(total_toman),0) AS total FROM orders WHERE status IN ('paid','processing','shipped','delivered')").first()
    ]);
    return json({orders:Number(orders?.total||0),customers:Number(customers?.total||0),products:Number(products?.total||0),low_stock_items:Number(stock?.total||0),revenue_toman:Number(revenue?.total||0)});
  }

  if(path==="/admin/settings"&&method==="GET"){
    gate=await gateFor("settings.manage_global");if(gate.error)return gate.error;
    const rows=await env.DB.prepare("SELECT key,value_json,is_public FROM store_settings ORDER BY key").all();
    return json({data:(rows.results||[]).map(r=>({...r,value:parseJson(r.value_json,{})}))});
  }
  if(path==="/admin/settings"&&method==="PUT"){
    gate=await gateFor("settings.manage_global");if(gate.error)return gate.error;
    if(!await requireCsrf())return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
    body=await bodyJson(request);const entries=Object.entries(body.settings||{});if(entries.length>100)return json({message:"تعداد تنظیمات بیش از حد مجاز است."},422);
    for(const [key,value] of entries){
      if(!/^[a-z0-9_.-]{2,140}$/i.test(key))return json({message:"کلید تنظیم نامعتبر است."},422);
      await env.DB.prepare("INSERT INTO store_settings(key,value_json,is_public,updated_by) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,is_public=excluded.is_public,updated_by=excluded.updated_by,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(key,JSON.stringify(value),key.startsWith("public.")?1:0,gate.user.id).run();
    }
    await audit(env,gate.user.id,"settings.updated","store_settings",null,request,null,{keys:entries.map(x=>x[0])});
    return json({success:true});
  }

  const receiptRouteParts=path.split("/");
  if(receiptRouteParts[1]==="admin"&&receiptRouteParts[2]==="orders"&&receiptRouteParts[4]==="receipts"&&(receiptRouteParts.length===6||receiptRouteParts.length===7)){
    gate=await gateFor("payments.manage");if(gate.error)return gate.error;
    const orderId=Number(receiptRouteParts[3]),receiptId=Number(receiptRouteParts[5]);
    const receipt=await env.DB.prepare("SELECT r.*,p.status AS payment_status FROM payment_receipts r JOIN payments p ON p.id=r.payment_id WHERE r.id=? AND r.order_id=?").bind(receiptId,orderId).first();
    if(!receipt)return json({message:"رسید پرداخت پیدا نشد."},404);
    if(method==="GET"&&receiptRouteParts[6]==="file"){
      const bytes=Uint8Array.from(atob(receipt.receipt_base64),ch=>ch.charCodeAt(0));
      return new Response(bytes,{headers:{"Content-Type":receipt.content_type,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
    }
    if(method==="GET")return json({receipt:{id:receipt.id,order_id:receipt.order_id,payment_id:receipt.payment_id,file_name:receipt.file_name,content_type:receipt.content_type,file_size:receipt.file_size,status:receipt.status,review_note:receipt.review_note,created_at:receipt.created_at,reviewed_at:receipt.reviewed_at}});
    if(method==="PATCH"){
      if(!await csrf(request,env))return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      const d=await bodyJson(request);
      if(!["approved","rejected"].includes(d.status))return json({message:"نتیجه بررسی رسید معتبر نیست."},422);
      if(receipt.status!=="pending_review")return json({message:"رسید قبلاً بررسی شده است."},409);
      const order=await env.DB.prepare("SELECT status,user_id FROM orders WHERE id=?").bind(orderId).first();
      if(!order)return json({message:"سفارش پیدا نشد."},404);
      const note=String(d.note||"").slice(0,500);
      // Claim the review first with a conditional write. Two admins racing on the same
      // receipt cannot both pass: only the request that changes the row continues.
      const claimed=await env.DB.prepare("UPDATE payment_receipts SET status=?,review_note=?,reviewed_by=?,reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND status='pending_review'").bind(d.status,note||null,gate.user.id,receiptId).run();
      if(Number(claimed.meta?.changes||0)!==1)return json({message:"رسید هم‌زمان توسط مدیر دیگری بررسی شد."},409);
      if(d.status==="approved"){
        await env.DB.batch([
          env.DB.prepare("UPDATE payments SET status='successful',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND order_id=?").bind(receipt.payment_id,orderId),
          env.DB.prepare("UPDATE orders SET status='paid',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(orderId),
          env.DB.prepare("INSERT INTO order_status_history(order_id,user_id,from_status,to_status,note) VALUES(?,?,?,?,?)").bind(orderId,gate.user.id,order.status,"paid",note||"Manual receipt approved"),
          env.DB.prepare("INSERT INTO notifications(user_id,title,body,kind) VALUES(?,?,?,'order')").bind(order.user_id,"پرداخت سفارش تأیید شد","رسید پرداخت سفارش "+orderId+" تأیید شد.")
        ]);
      }else{
        await env.DB.batch([
          env.DB.prepare("INSERT INTO notifications(user_id,title,body,kind) VALUES(?,?,?,'order')").bind(order.user_id,"رسید پرداخت نیاز به اصلاح دارد",note||"رسید قابل تأیید نبود؛ لطفاً تصویر واضح‌تری ارسال کنید.")
        ]);
      }
      await audit(env,gate.user.id,"payment.receipt_"+d.status,"payment_receipt",receiptId,request,{status:receipt.status},{status:d.status,note});
      return json({success:true,status:d.status});
    }
  }

  if(path==="/admin/shipping-methods"){
    gate=await gateFor("settings.manage_global");if(gate.error)return gate.error;
    if(method==="GET"){const rows=await env.DB.prepare("SELECT id,name,code,description,price_toman,is_active,sort_order FROM shipping_methods ORDER BY sort_order,id").all();return json({data:rows.results||[]});}
    if(!await csrf(request,env))return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
    const d=await bodyJson(request),name=String(d.name||"").trim(),code=String(d.code||"").trim().toLowerCase(),price=Number(d.price_toman);
    if(!name||!/^[a-z0-9_-]{2,40}$/.test(code)||!Number.isSafeInteger(price)||price<0)return json({message:"نام، کد و هزینه ارسال معتبر الزامی است."},422);
    const desc=String(d.description||"").slice(0,500)||null,active=d.is_active===false?0:1,sort=Number(d.sort_order||0);
    if(method==="POST"){const created=await env.DB.prepare("INSERT INTO shipping_methods(name,code,description,price_toman,is_active,sort_order) VALUES(?,?,?,?,?,?)").bind(name,code,desc,price,active,sort).run();await audit(env,gate.user.id,"shipping_method.created","shipping_method",created.meta.last_row_id,request,null,d);return json({id:created.meta.last_row_id,name,code,description:desc,price_toman:price,is_active:!!active,sort_order:sort},201);}
    return json({message:"روش HTTP پشتیبانی نمی‌شود."},405);
  }
  const shippingMatch=path.match(/^\/admin\/shipping-methods\/(\d+)$/);
  if(shippingMatch){
    gate=await gateFor("settings.manage_global");if(gate.error)return gate.error;
    const id=Number(shippingMatch[1]),before=await env.DB.prepare("SELECT * FROM shipping_methods WHERE id=?").bind(id).first();
    if(!before)return json({message:"روش ارسال پیدا نشد."},404);
    if(method==="PUT"){
      if(!await csrf(request,env))return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      const d=await bodyJson(request),name=String(d.name||"").trim(),code=String(d.code||"").trim().toLowerCase(),price=Number(d.price_toman);
      if(!name||!/^[a-z0-9_-]{2,40}$/.test(code)||!Number.isSafeInteger(price)||price<0)return json({message:"نام، کد و هزینه ارسال معتبر الزامی است."},422);
      await env.DB.prepare("UPDATE shipping_methods SET name=?,code=?,description=?,price_toman=?,is_active=?,sort_order=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(name,code,String(d.description||"").slice(0,500)||null,price,d.is_active===false?0:1,Number(d.sort_order||0),id).run();
      await audit(env,gate.user.id,"shipping_method.updated","shipping_method",id,request,before,d);return json({success:true});
    }
    if(method==="DELETE"){
      if(!await csrf(request,env))return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      await env.DB.prepare("UPDATE shipping_methods SET is_active=0,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(id).run();
      await audit(env,gate.user.id,"shipping_method.deactivated","shipping_method",id,request,before,null);return new Response(null,{status:204});
    }
  }

  if(path==="/admin/store-settings"){
    gate=await gateFor("settings.manage_global");if(gate.error)return gate.error;
    if(method==="GET"){
      const rows=await env.DB.prepare("SELECT key,value_json FROM store_settings WHERE key IN ('store_profile','bank_transfer')").all();
      const settings={};for(const row of rows.results||[])settings[row.key]=parseJson(row.value_json,{});
      return json({settings});
    }
    if(method==="PUT"){
      if(!await csrf(request,env))return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      const d=await bodyJson(request),settings=d.settings||{};
      const profile=settings.store_profile||{},bank=settings.bank_transfer||{};
      const storeProfile={store_name:String(profile.store_name||"PC FASTER").trim().slice(0,100),tagline:String(profile.tagline||"").trim().slice(0,200),support_phone:String(profile.support_phone||"").trim().slice(0,40),whatsapp:String(profile.whatsapp||"").trim().slice(0,40),support_email:String(profile.support_email||"").trim().toLowerCase().slice(0,160),address:String(profile.address||"").trim().slice(0,500),hours:String(profile.hours||"").trim().slice(0,160),social:[]};
      const card=String(bank.card_number||"").replace(/[\s-]/g,""),iban=String(bank.iban||"").replace(/[\s-]/g,"").toUpperCase();
      const bankTransfer={bank_name:String(bank.bank_name||"").trim().slice(0,100),account_holder:String(bank.account_holder||"").trim().slice(0,120),card_number:card,iban};
      if(storeProfile.support_email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(storeProfile.support_email))return json({message:"ایمیل پشتیبانی معتبر نیست."},422);
      if(card&&(!/^\d{16}$/.test(card)))return json({message:"شماره کارت باید ۱۶ رقم باشد."},422);
      if(iban&&(!/^IR\d{24}$/.test(iban)))return json({message:"شماره شبا باید با IR و ۲۴ رقم وارد شود."},422);
      if((card||iban||bankTransfer.bank_name)&&!bankTransfer.account_holder)return json({message:"برای اطلاعات واریز، نام صاحب حساب الزامی است."},422);
      const before=await env.DB.prepare("SELECT key,value_json FROM store_settings WHERE key IN ('store_profile','bank_transfer')").all();
      await env.DB.batch([
        env.DB.prepare("INSERT INTO store_settings(key,value_json,is_public) VALUES('store_profile',?,1) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,is_public=1").bind(JSON.stringify(storeProfile)),
        env.DB.prepare("INSERT INTO store_settings(key,value_json,is_public) VALUES('bank_transfer',?,1) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,is_public=1").bind(JSON.stringify(bankTransfer))
      ]);
      await audit(env,gate.user.id,"store_settings.updated","store_setting",null,request,before,settings);
      return json({success:true,settings:{store_profile:storeProfile,bank_transfer:bankTransfer}});
    }
    return json({message:"روش HTTP پشتیبانی نمی‌شود."},405);
  }
  if(path==="/admin/homepage-sections"){
    gate=await gateFor("settings.manage_global");if(gate.error)return gate.error;
    if(method==="GET"){
      const row=await env.DB.prepare("SELECT value_json FROM store_settings WHERE key='homepage_sections'").first();
      return json({data:parseJson(row?.value_json,[])});
    }
    if(method==="PUT"){
      if(!await csrf(request,env))return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      const d=await bodyJson(request),sections=d.sections;
      if(!Array.isArray(sections)||sections.length>30)return json({message:"حداکثر ۳۰ بخش صفحه اصلی قابل ذخیره است."},422);
      for(const section of sections){
        if(!section||typeof section!=="object"||typeof section.id!=="string"||!section.id.trim()||typeof section.type!=="string"||!section.type.trim()||typeof section.visible!=="boolean"||!Number.isFinite(Number(section.order)))return json({message:"ساختار یکی از بخش‌ها معتبر نیست."},422);
      }
      const value=JSON.stringify(sections);
      if(value.length>80000)return json({message:"حجم محتوای صفحه اصلی بیش از حد مجاز است."},413);
      const before=await env.DB.prepare("SELECT value_json FROM store_settings WHERE key='homepage_sections'").first();
      await env.DB.prepare("INSERT INTO store_settings(key,value_json,is_public) VALUES('homepage_sections',?,1) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,is_public=1").bind(value).run();
      await audit(env,gate.user.id,"homepage_sections.updated","store_setting","homepage_sections",request,before,sections);
      return json({success:true,count:sections.length});
    }
    return json({message:"روش HTTP پشتیبانی نمی‌شود."},405);
  }

  return null;
}

async function handle(request, env, ctx) {
  if (!env.DB) return json({message:"پیکربندی دیتابیس Worker ناقص است."},500);
  const url = new URL(request.url);
  if (url.pathname === "/healthz" || url.pathname === "/api/v1/health") {
    const row=await env.DB.prepare("SELECT COUNT(*) AS tables_count FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").first();
    return json({ok:true,service:"pc-faster-store-api",database:"connected",tables:Number(row?.tables_count||0),timestamp:new Date().toISOString()});
  }
  if (url.pathname === "/sanctum/csrf-cookie") {
    const token=cookieValue(request,CSRF_COOKIE)||randomToken();
    const headers=new Headers({"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
    headers.append("Set-Cookie",cookie(CSRF_COOKIE,token,{maxAge:60*60*24}));
    return new Response(JSON.stringify({csrf_token:token}),{status:200,headers});
  }
  if (url.pathname.startsWith("/api/v1/")) {
    if (request.method === "GET" && url.pathname === "/api/v1/categories") return json(await categoryTree(env,false));
    if (request.method === "GET" && url.pathname === "/api/v1/payment-options") return json({methods:[{id:"manual_receipt",label:"واریز و ارسال تصویر رسید",enabled:true},{id:"gateway",label:"پرداخت آنلاین",enabled:false,reason:"درگاه هنوز پیکربندی نشده است."}]});
    if (request.method === "GET" && url.pathname === "/api/v1/shipping-methods") {
      const rows=await env.DB.prepare("SELECT id,name,code,description,price_toman FROM shipping_methods WHERE is_active=1 ORDER BY sort_order,id").all();
      return json({data:rows.results||[]});
    }
    if (request.method === "GET" && url.pathname === "/api/v1/storefront") {
      const settings=await env.DB.prepare("SELECT key,value_json FROM store_settings WHERE is_public=1 ORDER BY key").all();
      const banners=await env.DB.prepare("SELECT id,slot,title,description,image_path,href,action_label,sort_order FROM banners WHERE is_active=1 AND (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>=?) ORDER BY sort_order,id").bind(new Date().toISOString(),new Date().toISOString()).all();
      const pages=await env.DB.prepare("SELECT id,title,slug,body,meta_title,meta_description,published_at FROM content_pages WHERE status='published' ORDER BY updated_at DESC").all();
      const navigation=await env.DB.prepare("SELECT id,parent_id,label,href,sort_order AS position,is_active FROM navigation_items WHERE is_active=1 ORDER BY sort_order,id").all();
      const shipping=await env.DB.prepare("SELECT code,name,price_toman FROM shipping_methods WHERE is_active=1 ORDER BY sort_order,id").all();
      return json({settings:(settings.results||[]).map(x=>({key:x.key,value:parseJson(x.value_json,null)})),banners:banners.results||[],pages:pages.results||[],navigation:navigation.results||[],shipping_methods:shipping.results||[]});
    }

    if (request.method === "GET" && url.pathname === "/api/v1/products") {
      const includePreviewDemo = isPreviewStorefrontRequest(request);
      return json(await publicProducts(url,env,includePreviewDemo));
    }
    if (request.method === "GET" && url.pathname.startsWith("/api/v1/products/")) {
      const includePreviewDemo = isPreviewStorefrontRequest(request);
      const product=await productBySlug(env,decodeURIComponent(url.pathname.slice("/api/v1/products/".length)),includePreviewDemo);
      return product?json(product):json({message:"محصول پیدا نشد."},404);
    }
    const path=url.pathname.replace("/api/v1","");
    if(path==="/account/password" && request.method==="POST"){
      if(!await csrf(request,env))return json({message:"درخواست از نظر CSRF معتبر نیست."},419);

      // Password changes are available to both customer and administrator sessions.
      const sessionOptions=[
        {cookieName:SESSION_COOKIE,token:cookieValue(request,SESSION_COOKIE)},
        {cookieName:"pcf_customer_session",token:cookieValue(request,"pcf_customer_session")}
      ];
      let account=null,activeToken=null;
      for(const option of sessionOptions){
        if(!option.token)continue;
        const candidate=await currentUser(request,env,option.cookieName);
        if(candidate){account=candidate;activeToken=option.token;break;}
      }
      if(!account||!activeToken)return json({message:"برای تغییر رمز عبور ابتدا وارد حساب خود شوید."},401);

      const data=await bodyJson(request);
      const currentPassword=String(data.current_password||"");
      const newPassword=String(data.new_password||"");
      if(!currentPassword||currentPassword.length>200||newPassword.length<12||newPassword.length>200)
        return json({message:"رمز فعلی الزامی است و رمز جدید باید حداقل ۱۲ کاراکتر داشته باشد."},422);
      if(currentPassword===newPassword)return json({message:"رمز جدید باید با رمز فعلی متفاوت باشد."},422);

      const stored=await env.DB.prepare("SELECT password_hash FROM users WHERE id=? AND is_active=1 AND deleted_at IS NULL").bind(account.id).first();
      const parts=String(stored?.password_hash||"").split("$");
      const iterations=Number(parts[1]);
      let valid=false;
      if(parts.length===4&&parts[0]==="pbkdf2"&&Number.isInteger(iterations)&&iterations>=10000&&iterations<=1000000&&/^[a-f0-9]{32}$/i.test(parts[2])&&/^[a-f0-9]{64}$/i.test(parts[3])){
        const salt=Uint8Array.from(parts[2].match(/.{2}/g)||[],x=>parseInt(x,16));
        const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(currentPassword),"PBKDF2",false,["deriveBits"]);
        const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt,iterations,hash:"SHA-256"},key,256);
        const actual=Array.from(new Uint8Array(bits),b=>b.toString(16).padStart(2,"0")).join("");
        let mismatch=actual.length^parts[3].length;
        for(let i=0;i<Math.min(actual.length,parts[3].length);i++)mismatch|=actual.charCodeAt(i)^parts[3].charCodeAt(i);
        valid=mismatch===0;
      }
      if(!valid)return json({message:"رمز عبور فعلی صحیح نیست."},403);

      const salt=randomToken(16),newIterations=210000;
      const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(newPassword),"PBKDF2",false,["deriveBits"]);
      const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:Uint8Array.from(salt.match(/.{2}/g),x=>parseInt(x,16)),iterations:newIterations,hash:"SHA-256"},key,256);
      const hash=Array.from(new Uint8Array(bits),b=>b.toString(16).padStart(2,"0")).join("");
      const encoded="pbkdf2$"+newIterations+"$"+salt+"$"+hash;
      const now=new Date().toISOString();
      await env.DB.prepare("UPDATE users SET password_hash=? WHERE id=? AND is_active=1 AND deleted_at IS NULL").bind(encoded,account.id).run();
      const revoked=await env.DB.prepare("UPDATE user_sessions SET revoked_at=? WHERE user_id=? AND token_hash<>? AND revoked_at IS NULL").bind(now,account.id,await sha256(activeToken)).run();
      await audit(env,account.id,"account.password_changed","user",account.id,request,null,{other_sessions_revoked:Number(revoked.meta?.changes||0)});
      return json({success:true,message:"رمز عبور با موفقیت تغییر کرد. نشست‌های دیگر حساب بسته شدند.",other_sessions_revoked:Number(revoked.meta?.changes||0)});
    }
    if(path.startsWith("/admin/")){const extra=await adminExtraRoutes(request,env,path,url,ctx);if(extra)return extra;}
    if(path.startsWith("/customer/")){const customerResponse=await customerAuthRoutes(request,env,path);if(customerResponse)return customerResponse;}
    if(path.startsWith("/customer/")){const customerDataResponse=await customerDataRoutes(request,env,path,url);if(customerDataResponse)return customerDataResponse;}
    if(path==="/auth/login" && request.method==="POST"){
      if(!await csrf(request,env))return json({message:"درخواست از نظر CSRF معتبر نیست. صفحه را تازه‌سازی کنید."},419);
      const data=await bodyJson(request);
      const email=String(data.email||"").trim().toLowerCase(), password=String(data.password||"");
      if(!email||!password||password.length>1024)return json({message:"ایمیل یا رمز عبور معتبر نیست."},422);
      const user=await env.DB.prepare("SELECT id,name,email,password_hash,is_active FROM users WHERE email=? COLLATE NOCASE AND deleted_at IS NULL LIMIT 1").bind(email).first();
      // Password verification is implemented with PBKDF2 hashes; plaintext passwords are never stored.
      let valid=false;
      if(user?.password_hash){
        const p=String(user.password_hash).split("$");
        if(p.length===4 && p[0]==="pbkdf2"){
          const iterations=Number(p[1]), salt=Uint8Array.from(p[2].match(/.{1,2}/g)||[],x=>parseInt(x,16));
          const expected=p[3], key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
          const derived=await crypto.subtle.deriveBits({name:"PBKDF2",salt,iterations,hash:"SHA-256"},key,256);
          const actual=Array.from(new Uint8Array(derived),b=>b.toString(16).padStart(2,"0")).join("");
          valid=actual.length===expected.length && actual===expected;
        }
      }
      const identityHash=await sha256(email), ipHash=await sha256(request.headers.get("CF-Connecting-IP")||"unknown");
      const cutoff=new Date(Date.now()-15*60*1000).toISOString();
      const hits=await env.DB.prepare("SELECT COUNT(*) AS hits FROM login_attempts WHERE identity_hash=? AND ip_hash=? AND succeeded=0 AND attempted_at>?").bind(identityHash,ipHash,cutoff).first();
      if(Number(hits?.hits||0)>=8)return json({message:"تعداد تلاش‌های ورود بیش از حد مجاز است. ۱۵ دقیقه دیگر تلاش کنید."},429);
      if(!user||!toBool(user.is_active)||!valid){await env.DB.prepare("INSERT INTO login_attempts(identity_hash,ip_hash,succeeded) VALUES(?,?,0)").bind(identityHash,ipHash).run();return json({message:"ایمیل یا رمز عبور اشتباه است."},401);}
      await env.DB.prepare("INSERT INTO login_attempts(identity_hash,ip_hash,succeeded) VALUES(?,?,1)").bind(identityHash,ipHash).run();
      const roles=await env.DB.prepare("SELECT r.id,r.name,r.slug FROM roles r JOIN role_user ru ON ru.role_id=r.id WHERE ru.user_id=?").bind(user.id).all();
      if(!(roles.results||[]).length)return json({message:"برای این حساب نقش مدیریتی تعریف نشده است."},403);
      const csrfToken=cookieValue(request,CSRF_COOKIE);
      if(!csrfToken)return json({message:"نشست CSRF معتبر نیست."},419);
      const sessionToken=randomToken(), tokenHash=await sha256(sessionToken), csrfHash=await sha256(csrfToken);
      const expiry=new Date(Date.now()+SESSION_DAYS*86400000).toISOString();
      await env.DB.prepare("INSERT INTO user_sessions(id,user_id,token_hash,csrf_token_hash,ip_address,user_agent,expires_at) VALUES(?,?,?,?,?,?,?)")
        .bind(crypto.randomUUID(),user.id,tokenHash,csrfHash,request.headers.get("CF-Connecting-IP"),request.headers.get("User-Agent"),expiry).run();
      const h=new Headers({"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
      h.append("Set-Cookie",cookie(SESSION_COOKIE,sessionToken,{httpOnly:true,maxAge:SESSION_DAYS*86400}));
      h.append("Set-Cookie",cookie(CSRF_COOKIE,csrfToken,{maxAge:SESSION_DAYS*86400}));
      return new Response(JSON.stringify({user:{id:user.id,name:user.name,email:user.email,is_active:!!user.is_active,roles:roles.results}}),{status:200,headers:h});
    }
    if(path==="/auth/me" && request.method==="GET"){
      const user=await currentUser(request,env);
      if(!user)return json({message:"نشست معتبر نیست."},401);
      return json({user:{id:user.id,name:user.name,email:user.email,is_active:!!user.is_active,roles:user.roles}});
    }
    if(path==="/auth/logout" && request.method==="POST"){
      if(!await csrf(request,env))return json({message:"درخواست از نظر CSRF معتبر نیست."},419);
      const token=cookieValue(request,SESSION_COOKIE);
      if(token)await env.DB.prepare("UPDATE user_sessions SET revoked_at=? WHERE token_hash=?").bind(new Date().toISOString(),await sha256(token)).run();
      const h=new Headers();h.append("Set-Cookie",cookie(SESSION_COOKIE,"",{httpOnly:true,maxAge:0}));h.append("Set-Cookie",cookie(CSRF_COOKIE,"",{maxAge:0}));
      return new Response(null,{status:204,headers:h});
    }
    if(path==="/admin/categories" && (request.method==="GET"||request.method==="POST"))return adminCategory(request,env,null,request.method);
    const categoryMatch=path.match(/^\/admin\/categories\/(\d+)$/);
    if(categoryMatch)return adminCategory(request,env,Number(categoryMatch[1]),request.method);
    if(path==="/admin/products" && (request.method==="GET"||request.method==="POST"))return adminProducts(request,env,null,request.method,url);
    const productMatch=path.match(/^\/admin\/products\/(\d+)$/);
    if(productMatch)return adminProducts(request,env,Number(productMatch[1]),request.method,url);
    if(path==="/admin/preferences" && request.method==="GET")return preferences(request,env,"GET","personal");
    if(path==="/admin/preferences/personal" && request.method==="PUT")return preferences(request,env,"PUT","personal");
    if(path==="/admin/preferences/global" && request.method==="PUT")return preferences(request,env,"PUT","global");
  }
  return json({message:"مسیر موردنظر پیدا نشد."},404);
}

export default {
  async fetch(request, env, ctx) {
    const cors=corsHeaders(request);
    if(request.method==="OPTIONS")return new Response(null,{status:cors.allowed?204:403,headers:cors.headers});
    if(request.headers.has("Origin") && !cors.allowed)return json({message:"Origin مجاز نیست."},403);
    try {
      const response=await handle(request,env,ctx);
      if(!cors.allowed)return response;
      const headers=new Headers(response.headers);
      cors.headers.forEach((value,key)=>headers.set(key,value));
      const cookies=response.headers.getAll ? response.headers.getAll("Set-Cookie") : [];
      if(cookies.length){headers.delete("Set-Cookie");for(const value of cookies)headers.append("Set-Cookie",value);}
      return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
    } catch (error) {
      // Do not leak query values, SQL, stack traces, or stored credentials to clients.
      console.error(JSON.stringify({service:"pc-faster-store-api",message:String(error)}));
      return json({message:"خطای داخلی سرور رخ داد."},500);
    }
  }
};
