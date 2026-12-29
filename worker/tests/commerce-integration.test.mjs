// Integration tests: the real Worker (src/index.js) runs against a real migrated SQLite
// database through the D1-compatible adapter in tests/helpers/d1-sqlite.mjs.
// Covers: customer registration, orders with optional Idempotency-Key, stock reservation,
// manual receipt upload and admin approval. No Worker code path is stubbed.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { openMigratedDatabase, d1 } from "./helpers/d1-sqlite.mjs";

const ORIGIN = "https://pc-faster.example";
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]);
const PNG_BASE64 = PNG_BYTES.toString("base64");

async function sha256Hex(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, "0")).join("");
}

function seed(db) {
  db.exec(`
    INSERT INTO categories(id,name,slug,is_active) VALUES(10,'GPU','gpu-test',1);
    INSERT INTO products(id,category_id,name,slug,sku,price_toman,status,is_demo)
      VALUES(100,10,'Test GPU','test-gpu','TEST-GPU-1',1000000,'active',0);
    INSERT INTO inventories(warehouse_id,product_id,quantity,reserved_quantity) VALUES(1,100,5,0);
    INSERT INTO shipping_methods(name,code,price_toman,is_active) VALUES('Post','post',50000,1);
  `);
}

// Creates a browser-like customer: CSRF cookie + registered session.
async function registerCustomer(env, email) {
  const csrfRes = await worker.fetch(new Request(ORIGIN + "/sanctum/csrf-cookie"), env);
  const xsrf = /XSRF-TOKEN=([^;]+)/.exec(csrfRes.headers.get("Set-Cookie") || "")?.[1];
  assert.ok(xsrf && xsrf.length >= 32, "csrf cookie issued");
  const reg = await worker.fetch(new Request(ORIGIN + "/api/v1/customer/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: `XSRF-TOKEN=${xsrf}`, "X-XSRF-TOKEN": xsrf },
    body: JSON.stringify({ name: "Test Customer", email, password: "correct-horse-battery" }),
  }), env);
  assert.equal(reg.status, 200, "registration succeeds");
  const session = /pcf_customer_session=([^;]+)/.exec(reg.headers.get("Set-Cookie") || "")?.[1];
  assert.ok(session, "customer session cookie issued");
  const userId = (await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first()).id;
  return { xsrf, session, userId, cookie: `pcf_customer_session=${session}; XSRF-TOKEN=${xsrf}` };
}

async function addAddress(env, userId) {
  const r = await env.DB.prepare(
    "INSERT INTO customer_addresses(user_id,title,receiver,phone,province,city,detail,postal_code) VALUES(?,?,?,?,?,?,?,?)"
  ).bind(userId, "Home", "Test Customer", "09120000000", "Tehran", "Tehran", "Street 1", "1234567890").run();
  return Number(r.meta.last_row_id);
}

function orderRequest(customer, body, extraHeaders = {}) {
  return new Request(ORIGIN + "/api/v1/customer/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: customer.cookie, "X-XSRF-TOKEN": customer.xsrf, ...extraHeaders },
    body: JSON.stringify(body),
  });
}

function setup() {
  const db = openMigratedDatabase();
  seed(db);
  return { db, env: { DB: d1(db) } };
}

test("order without Idempotency-Key keeps the original behaviour (backward compatible)", async () => {
  const { db, env } = setup();
  const c = await registerCustomer(env, "a@example.com");
  const addressId = await addAddress(env, c.userId);
  const body = { items: [{ product_slug: "test-gpu", quantity: 1 }], address_id: addressId, shipping_method: "post", payment_method: "manual_receipt" };
  const res = await worker.fetch(orderRequest(c, body), env);
  assert.equal(res.status, 201);
  const json = await res.json();
  assert.equal(json.order.total_toman, 1050000);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM orders").get().n, 1);
  assert.equal(db.prepare("SELECT reserved_quantity AS r FROM inventories WHERE product_id=100").get().r, 1);
});

test("Idempotency-Key: a retry with the same key and body returns the stored order and creates nothing new", async () => {
  const { db, env } = setup();
  const c = await registerCustomer(env, "b@example.com");
  const addressId = await addAddress(env, c.userId);
  const body = { items: [{ product_slug: "test-gpu", quantity: 2 }], address_id: addressId, shipping_method: "post", payment_method: "manual_receipt" };
  const key = "order-key-0001";

  const first = await worker.fetch(orderRequest(c, body, { "Idempotency-Key": key }), env);
  assert.equal(first.status, 201);
  const firstJson = await first.json();

  const retry = await worker.fetch(orderRequest(c, body, { "Idempotency-Key": key }), env);
  assert.equal(retry.status, 201);
  assert.equal(retry.headers.get("Idempotent-Replayed"), "true");
  const retryJson = await retry.json();
  assert.deepEqual(retryJson, firstJson);

  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM orders").get().n, 1, "no duplicate order row");
  assert.equal(db.prepare("SELECT reserved_quantity AS r FROM inventories WHERE product_id=100").get().r, 2, "stock reserved once");
});

test("Idempotency-Key reused with a different body is rejected with 422", async () => {
  const { env } = setup();
  const c = await registerCustomer(env, "c@example.com");
  const addressId = await addAddress(env, c.userId);
  const key = "order-key-0002";
  const body = { items: [{ product_slug: "test-gpu", quantity: 1 }], address_id: addressId, shipping_method: "post" };
  assert.equal((await worker.fetch(orderRequest(c, body, { "Idempotency-Key": key }), env)).status, 201);
  const changed = { ...body, items: [{ product_slug: "test-gpu", quantity: 3 }] };
  const res = await worker.fetch(orderRequest(c, changed, { "Idempotency-Key": key }), env);
  assert.equal(res.status, 422);
});

test("a malformed Idempotency-Key is rejected before any write", async () => {
  const { db, env } = setup();
  const c = await registerCustomer(env, "d@example.com");
  const addressId = await addAddress(env, c.userId);
  const body = { items: [{ product_slug: "test-gpu", quantity: 1 }], address_id: addressId, shipping_method: "post" };
  const res = await worker.fetch(orderRequest(c, body, { "Idempotency-Key": "bad key!" }), env);
  assert.equal(res.status, 422);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM request_idempotency").get().n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM orders").get().n, 0);
});

test("a rejected order (out of stock) releases its key so the same key can be retried after restocking", async () => {
  const { db, env } = setup();
  const c = await registerCustomer(env, "e@example.com");
  const addressId = await addAddress(env, c.userId);
  const key = "order-key-0003";
  const body = { items: [{ product_slug: "test-gpu", quantity: 9 }], address_id: addressId, shipping_method: "post" };

  const failed = await worker.fetch(orderRequest(c, body, { "Idempotency-Key": key }), env);
  assert.equal(failed.status, 409);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM request_idempotency WHERE idempotency_key=?").get(key).n, 0, "claim released");

  db.exec("UPDATE inventories SET quantity=20 WHERE product_id=100;");
  const ok = await worker.fetch(orderRequest(c, body, { "Idempotency-Key": key }), env);
  assert.equal(ok.status, 201);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM orders").get().n, 1);
});

test("manual receipt: customer uploads a real PNG, admin approves once, second review is refused", async () => {
  const { db, env } = setup();
  const c = await registerCustomer(env, "f@example.com");
  const addressId = await addAddress(env, c.userId);
  const created = await worker.fetch(orderRequest(c, { items: [{ product_slug: "test-gpu", quantity: 1 }], address_id: addressId, shipping_method: "post" }, { "Idempotency-Key": "order-key-0004" }), env);
  const orderId = (await created.json()).order.id;

  const upload = await worker.fetch(new Request(`${ORIGIN}/api/v1/customer/orders/${orderId}/receipt`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: c.cookie, "X-XSRF-TOKEN": c.xsrf },
    body: JSON.stringify({ file_name: "pay.png", content_type: "image/png", data_base64: PNG_BASE64 }),
  }), env);
  assert.equal(upload.status, 201, await upload.clone().text());
  const receiptId = (await upload.json()).receipt.id;

  // Real admin session: super-admin role (seeded by 0001) plus a session row we control.
  const adminToken = "a".repeat(48), adminCsrf = "b".repeat(48);
  db.exec("INSERT INTO users(id,name,email,password_hash) VALUES(900,'Admin','admin@example.com','x');");
  db.exec("INSERT INTO role_user(role_id,user_id) SELECT id,900 FROM roles WHERE slug='super-admin';");
  db.prepare("INSERT INTO user_sessions(id,user_id,token_hash,csrf_token_hash,expires_at) VALUES('adm',900,?,?,?)")
    .run(await sha256Hex(adminToken), await sha256Hex(adminCsrf), new Date(Date.now() + 3600e3).toISOString());
  const adminCookie = `pcf_session=${adminToken}; XSRF-TOKEN=${adminCsrf}`;
  const review = (status) => worker.fetch(new Request(`${ORIGIN}/api/v1/admin/orders/${orderId}/receipts/${receiptId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: adminCookie, "X-XSRF-TOKEN": adminCsrf },
    body: JSON.stringify({ status, note: "ok" }),
  }), env);

  const approved = await review("approved");
  assert.equal(approved.status, 200, await approved.clone().text());
  assert.equal(db.prepare("SELECT status FROM orders WHERE id=?").get(orderId).status, "paid");
  assert.equal(db.prepare("SELECT status FROM payment_receipts WHERE id=?").get(receiptId).status, "approved");
  assert.equal(db.prepare("SELECT status FROM payments WHERE order_id=?").get(orderId).status, "successful");

  const again = await review("rejected");
  assert.equal(again.status, 409, "an already-reviewed receipt cannot be changed");
  assert.equal(db.prepare("SELECT status FROM payment_receipts WHERE id=?").get(receiptId).status, "approved");
});

test("manual receipt: a non-image body is refused by content sniffing", async () => {
  const { env } = setup();
  const c = await registerCustomer(env, "g@example.com");
  const addressId = await addAddress(env, c.userId);
  const created = await worker.fetch(orderRequest(c, { items: [{ product_slug: "test-gpu", quantity: 1 }], address_id: addressId, shipping_method: "post" }), env);
  const orderId = (await created.json()).order.id;
  const fake = Buffer.from("this is not an image at all").toString("base64");
  const res = await worker.fetch(new Request(`${ORIGIN}/api/v1/customer/orders/${orderId}/receipt`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: c.cookie, "X-XSRF-TOKEN": c.xsrf },
    body: JSON.stringify({ file_name: "pay.png", content_type: "image/png", data_base64: fake }),
  }), env);
  assert.equal(res.status, 422);
});
