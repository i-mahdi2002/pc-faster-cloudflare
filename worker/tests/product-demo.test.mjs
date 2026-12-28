import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const role = [{ id: 1, name: "Owner", slug: "super-admin" }];
async function hash(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, "0")).join("");
}
function database(csrfHash, existingProduct = null) {
  const writes = [];
  return { writes, prepare(sql) {
    const q = { values: [], bind(...values) { this.values = values; return this; } };
    q.first = async () => {
      if (sql.includes("FROM user_sessions s JOIN users u")) return { id: 1, name: "Owner", email: "owner@example.com", is_active: 1 };
      if (sql.includes("SELECT id FROM categories WHERE id=?")) return { id: 1 };
      if (sql.includes("SELECT * FROM products WHERE id=? AND deleted_at IS NULL")) return existingProduct;
      return null;
    };
    q.all = async () => {
      if (sql.includes("SELECT csrf_token_hash FROM user_sessions")) return { results: [{ csrf_token_hash: csrfHash }] };
      if (sql.includes("FROM roles r JOIN role_user ru ON ru.role_id=r.id")) return { results: role };
      return { results: [] };
    };
    q.run = async () => { writes.push({ sql, values: q.values }); return { meta: { last_row_id: 7, changes: 1 } }; };
    return q;
  } };
}
const product = { category_id: 1, name: "Test", slug: "test", sku: "TEST-1", price_toman: 1000, status: "draft", is_featured: false };
async function requestProduct(body, { method = "POST", id = 7, existingProduct = null } = {}) {
  const token = "d".repeat(48);
  const DB = database(await hash(token), existingProduct);
  const response = await worker.fetch(new Request("https://pc-faster.example/api/v1/admin/products" + (method === "PUT" ? "/" + id : ""), {
    method,
    headers: { "Content-Type": "application/json", Cookie: `pcf_session=session; XSRF-TOKEN=${token}`, "X-XSRF-TOKEN": token },
    body: JSON.stringify(body),
  }), { DB });
  return { response, DB };
}
test("requires an explicit demo status", async () => {
  const { response, DB } = await requestProduct(product);
  assert.equal(response.status, 422);
  assert.deepEqual(DB.writes, []);
});
test("allows verified products when explicitly marked non-demo", async () => {
  const { response, DB } = await requestProduct({ ...product, is_demo: false });
  assert.equal(response.status, 201);
  const write = DB.writes.find(x => x.sql.startsWith("INSERT INTO products"));
  assert.ok(write);
  assert.equal(write.values[12], 0);
});
test("keeps explicitly marked demo products hidden", async () => {
  const { response, DB } = await requestProduct({ ...product, is_demo: true });
  assert.equal(response.status, 201);
  const write = DB.writes.find(x => x.sql.startsWith("INSERT INTO products"));
  assert.ok(write);
  assert.equal(write.values[12], 1);
});

test("preserves verified status when an existing verified product is edited", async () => {
  const existingProduct = { id: 7, is_demo: 0, status: "active", name: "Existing verified product" };
  const { response, DB } = await requestProduct({ ...product, is_demo: false }, { method: "PUT", id: 7, existingProduct });
  assert.equal(response.status, 200);
  const write = DB.writes.find(x => x.sql.startsWith("UPDATE products SET"));
  assert.ok(write);
  assert.equal(write.values[12], 0);
});
