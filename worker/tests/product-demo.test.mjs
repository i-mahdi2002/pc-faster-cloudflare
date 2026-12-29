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


function publicDemoDatabase() {
  const statements = [];
  const demoRow = {
    id: 501,
    category_id: 3,
    brand_id: null,
    name: "نمونه کارت گرافیک Preview",
    slug: "preview-demo-gpu",
    sku: "PREVIEW-DEMO-GPU",
    model: "DEMO-GPU",
    short_description: "محتوای نمونه محیط Preview",
    description: "این محصول صرفاً آزمایشی است.",
    price_toman: 1000000,
    compare_at_price_toman: null,
    status: "active",
    is_featured: 0,
    is_demo: 1,
    category_name: "کارت گرافیک",
    category_slug: "gpu",
    brand_name: null,
    brand_slug: null,
    stock_quantity: 0,
    images_json: "[]",
    variants_json: "[]",
    specs_json: "[]",
    warranties_json: "[]",
  };

  return {
    statements,
    prepare(sql) {
      const statement = {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        first: async () => {
          if (sql.includes("COUNT(*) AS total")) return { total: sql.includes("p.is_demo=0") ? 0 : 1 };
          if (sql.includes("FROM products p") && sql.includes("WHERE p.slug=?")) {
            return sql.includes("p.is_demo=0") ? null : demoRow;
          }
          return null;
        },
        all: async () => {
          if (sql.includes("FROM products p") && sql.includes("ORDER BY")) {
            return { results: sql.includes("p.is_demo=0") ? [] : [demoRow] };
          }
          return { results: [] };
        },
        run: async () => ({ meta: { changes: 0, last_row_id: 0 } }),
      };
      statements.push(statement);
      return statement;
    },
  };
}

test("Preview storefront can display demo catalog while Production stays filtered", async () => {
  const previewDB = publicDemoDatabase();
  const previewResponse = await worker.fetch(new Request(
    "https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/api/v1/products?per_page=60"
  ), { DB: previewDB });
  assert.equal(previewResponse.status, 200);
  const preview = await previewResponse.json();
  assert.equal(preview.total, 1);
  assert.equal(preview.data[0].is_demo, true);
  assert.equal(preview.data[0].contentMode, "demo");
  assert.ok(previewDB.statements.some(statement =>
    statement.sql.includes("FROM products p") && !statement.sql.includes("p.is_demo=0")
  ));

  const productionDB = publicDemoDatabase();
  const productionResponse = await worker.fetch(new Request(
    "https://pc-faster-storefront.mmqb2002-04f.workers.dev/api/v1/products?per_page=60"
  ), { DB: productionDB });
  assert.equal(productionResponse.status, 200);
  const production = await productionResponse.json();
  assert.equal(production.total, 0);
  assert.deepEqual(production.data, []);
  assert.ok(productionDB.statements.some(statement =>
    statement.sql.includes("FROM products p") && statement.sql.includes("p.is_demo=0")
  ));
});

test("Preview product detail can resolve demo records, but direct API and Production hosts cannot", async () => {
  const previewDB = publicDemoDatabase();
  const previewResponse = await worker.fetch(new Request(
    "https://pc-faster-storefront-preview.mmqb2002-04f.workers.dev/api/v1/products/preview-demo-gpu"
  ), { DB: previewDB });
  assert.equal(previewResponse.status, 200);
  assert.equal((await previewResponse.json()).contentMode, "demo");

  const directApiDB = publicDemoDatabase();
  const directApiResponse = await worker.fetch(new Request(
    "https://pc-faster-store-preview-api.mmqb2002-04f.workers.dev/api/v1/products/preview-demo-gpu"
  ), { DB: directApiDB });
  assert.equal(directApiResponse.status, 404);

  const productionDB = publicDemoDatabase();
  const productionResponse = await worker.fetch(new Request(
    "https://pc-faster-storefront.mmqb2002-04f.workers.dev/api/v1/products/preview-demo-gpu"
  ), { DB: productionDB });
  assert.equal(productionResponse.status, 404);
});
