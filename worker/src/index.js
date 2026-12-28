/**
 * PC FASTER Store API
 * Independent Cloudflare Worker for the PC FASTER storefront and administrator panel.
 * D1 is bound exclusively to this Worker; no AI Agent resource is referenced.
 */
const SESSION_COOKIE = "pcf_session";
const CSRF_COOKIE = "XSRF-TOKEN";
const SESSION_DAYS = 7;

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
  const sessionToken = cookieValue(request, SESSION_COOKIE) || cookieValue(request, "pcf_customer_session");
  if (!sessionToken) return true;
  const tokenHash = await sha256(sessionToken);
  const row = await env.DB.prepare(
    "SELECT csrf_token_hash FROM user_sessions WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?"
  ).bind(tokenHash, new Date().toISOString()).first();
  return !!row && row.csrf_token_hash === await sha256(cookieToken);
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

async function productBySlug(env, slug) {
  const row = await env.DB.prepare(
    "SELECT p.*,c.name AS category_name,c.slug AS category_slug,b.name AS brand_name,b.slug AS brand_slug," +
    "(SELECT COALESCE(SUM(i.quantity-i.reserved_quantity),0) FROM inventories i WHERE i.product_id=p.id) AS stock_quantity," +
    "(SELECT json_group_array(json_object('id',x.id,'path',x.path,'alt',x.alt,'position',x.position,'is_primary',x.is_primary)) FROM (SELECT * FROM product_images WHERE product_id=p.id ORDER BY is_primary DESC,position) x) AS images_json," +
    "(SELECT json_group_array(json_object('id',v.id,'sku',v.sku,'name',v.name,'attributes',json(v.attributes_json),'price_delta_toman',v.price_delta_toman,'is_active',v.is_active)) FROM product_variants v WHERE v.product_id=p.id AND v.is_active=1) AS variants_json " +
    "FROM products p LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id WHERE p.slug=? AND p.status='active' AND p.deleted_at IS NULL LIMIT 1"
  ).bind(slug).first();
  return row ? normalizeProduct(row) : null;
}

async function publicProducts(url, env) {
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
    "(SELECT json_group_array(json_object('id',v.id,'sku',v.sku,'name',v.name,'attributes',json(v.attributes_json),'price_delta_toman',v.price_delta_toman,'is_active',v.is_active)) FROM product_variants v WHERE v.product_id=p.id AND v.is_active=1) AS variants_json "+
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
    const name=String(d.name||"").trim(), slug=String(d.slug||"").trim(), sku=String(d.sku||"").trim();
    const categoryId=Number(d.category_id), price=Number(d.price_toman);
    if(!name||!slug||!sku||!Number.isSafeInteger(categoryId)||categoryId<1||!Number.isSafeInteger(price)||price<0) return json({message:"نام، slug، SKU، دسته و قیمت معتبر الزامی است."},422);
    const category=await env.DB.prepare("SELECT id FROM categories WHERE id=?").bind(categoryId).first();
    if(!category) return json({message:"دسته‌بندی انتخاب‌شده وجود ندارد."},422);
    const fields=[categoryId,d.brand_id?Number(d.brand_id):null,name,slug,sku,d.model||null,d.short_description||null,d.description||null,price,d.compare_at_price_toman==null||d.compare_at_price_toman===""?null:Number(d.compare_at_price_toman),["draft","active","archived"].includes(d.status)?d.status:"draft",d.is_featured?1:0];
    if(method==="POST"){
      const result=await env.DB.prepare("INSERT INTO products(category_id,brand_id,name,slug,sku,model,short_description,description,price_toman,compare_at_price_toman,status,is_featured) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").bind(...fields).run();
      await audit(env,gate.user.id,"product.created","product",result.meta.last_row_id,request,null,d);
      return json({id:result.meta.last_row_id,category_id:categoryId,brand_id:fields[1],name,slug,sku,model:fields[5],short_description:fields[6],description:fields[7],price_toman:price,compare_at_price_toman:fields[9],status:fields[10],is_featured:!!fields[11],category:null,images:[],variants:[]},201);
    }
    const before=await env.DB.prepare("SELECT * FROM products WHERE id=? AND deleted_at IS NULL").bind(id).first();
    if(!before) return json({message:"محصول پیدا نشد."},404);
    await env.DB.prepare("UPDATE products SET category_id=?,brand_id=?,name=?,slug=?,sku=?,model=?,short_description=?,description=?,price_toman=?,compare_at_price_toman=?,status=?,is_featured=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(...fields,id).run();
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
    const user = await env.DB.prepare("SELECT id,name,email,password_hash,is_active FROM users WHERE email=? COLLATE NOCASE AND deleted_at IS NULL").bind(identity).first();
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

async function handle(request, env) {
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
    if (request.method === "GET" && url.pathname === "/api/v1/products") return json(await publicProducts(url,env));
    if (request.method === "GET" && url.pathname.startsWith("/api/v1/products/")) {
      const product=await productBySlug(env,decodeURIComponent(url.pathname.slice("/api/v1/products/".length)));
      return product?json(product):json({message:"محصول پیدا نشد."},404);
    }
    const path=url.pathname.replace("/api/v1","");
    if(path.startsWith("/customer/")){const customerResponse=await customerAuthRoutes(request,env,path);if(customerResponse)return customerResponse;}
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
  async fetch(request, env) {
    const cors=corsHeaders(request);
    if(request.method==="OPTIONS")return new Response(null,{status:cors.allowed?204:403,headers:cors.headers});
    if(request.headers.has("Origin") && !cors.allowed)return json({message:"Origin مجاز نیست."},403);
    try {
      const response=await handle(request,env);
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
