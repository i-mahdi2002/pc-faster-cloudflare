import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const roles = [{ id: 1, name: "Super Administrator", slug: "super-admin" }];

function createDatabase() {
  const writes = [];
  return {
    writes,
    prepare(sql) {
      const statement = {
        values: [],
        bind(...values) {
          this.values = values;
          return this;
        },
        async first() {
          if (sql.includes("FROM user_sessions s JOIN users u")) {
            return { session_id: "session-1", id: 1, name: "Admin", email: "admin@example.com", is_active: 1 };
          }
          if (sql.includes("SELECT (SELECT COUNT(*) FROM products WHERE category_id=?)")) {
            return { products: 0, children: 0 };
          }
          if (sql.includes("SELECT id FROM categories WHERE id=?")) return { id: 1 };
          if (sql.includes("SELECT * FROM categories WHERE id=?")) return { id: 1, name: "Test Category" };
          if (sql.includes("SELECT * FROM products WHERE id=? AND deleted_at IS NULL")) {
            return { id: 1, name: "Test Product", status: "draft" };
          }
          return null;
        },
        async all() {
          if (sql.includes("FROM roles r JOIN role_user ru ON ru.role_id=r.id")) return { results: roles };
          return { results: [] };
        },
        async run() {
          writes.push({ sql, values: this.values });
          return { meta: { last_row_id: 7 } };
        },
      };
      return statement;
    },
  };
}

const product = {
  category_id: 1,
  brand_id: null,
  name: "Test Product",
  slug: "test-product",
  sku: "SKU-TEST-1",
  price_toman: 1000,
  status: "draft",
  is_featured: false,
};

const cases = [
  { name: "rejects category creation without CSRF", path: "/api/v1/admin/categories", method: "POST", body: { name: "Test Category", slug: "test-category" } },
  { name: "rejects category update without CSRF", path: "/api/v1/admin/categories/1", method: "PUT", body: { name: "Test Category", slug: "test-category" } },
  { name: "rejects category deletion without CSRF", path: "/api/v1/admin/categories/1", method: "DELETE" },
  { name: "rejects product creation without CSRF", path: "/api/v1/admin/products", method: "POST", body: product },
  { name: "rejects product update without CSRF", path: "/api/v1/admin/products/1", method: "PUT", body: product },
  { name: "rejects product archival without CSRF", path: "/api/v1/admin/products/1", method: "DELETE" },
  { name: "rejects personal preference updates without CSRF", path: "/api/v1/admin/preferences/personal", method: "PUT", body: { preferences: { theme: "dark" } } },
  { name: "rejects brand deletion without CSRF", path: "/api/v1/admin/brands/1", method: "DELETE" },
  { name: "rejects coupon deactivation without CSRF", path: "/api/v1/admin/coupons/1", method: "DELETE" },
  { name: "rejects banner deactivation without CSRF", path: "/api/v1/admin/banners/1", method: "DELETE" },
  { name: "rejects content archival without CSRF", path: "/api/v1/admin/content/pages/1", method: "DELETE" },
  { name: "rejects account password changes without CSRF", path: "/api/v1/account/password", method: "POST", body: { current_password: "current-password", new_password: "a-strong-new-password" } },
];

for (const item of cases) {
  test(item.name, async () => {
    const DB = createDatabase();
    const headers = { Cookie: "pcf_session=valid-session" };
    if (item.body) headers["Content-Type"] = "application/json";
    const request = new Request("https://pc-faster.example" + item.path, {
      method: item.method,
      headers,
      body: item.body ? JSON.stringify(item.body) : undefined,
    });

    const response = await worker.fetch(request, { DB });
    assert.equal(response.status, 419);
    assert.deepEqual(DB.writes, []);
  });
}


async function passwordHash(password, saltHex, iterations) {
  const salt = Uint8Array.from(saltHex.match(/.{2}/g), pair => parseInt(pair, 16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256);
  const hash = Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, "0")).join("");
  return `pbkdf2$${iterations}$${saltHex}$${hash}`;
}

async function digestHex(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

function passwordChangeDatabase({ csrfHash, storedHash }) {
  const writes = [];
  return {
    writes,
    prepare(sql) {
      const statement = { values: [], bind(...values) { this.values = values; return this; } };
      statement.first = async () => {
        if (sql.includes("FROM user_sessions s JOIN users u")) {
          return { session_id: "session-1", id: 1, name: "Owner", email: "owner@example.com", is_active: 1 };
        }
        if (sql.includes("SELECT password_hash FROM users")) return { password_hash: storedHash };
        return null;
      };
      statement.all = async () => {
        if (sql.includes("SELECT csrf_token_hash FROM user_sessions")) return { results: [{ csrf_token_hash: csrfHash }] };
        if (sql.includes("FROM roles r JOIN role_user ru ON ru.role_id=r.id")) return { results: roles };
        return { results: [] };
      };
      statement.run = async () => {
        writes.push({ sql, values: statement.values });
        return { meta: { changes: 1, last_row_id: 7 } };
      };
      return statement;
    },
  };
}

test("changes a password for an authenticated administrator and revokes other sessions", async () => {
  const csrfToken = "f".repeat(48);
  const currentPassword = "CurrentPassw0rd!";
  const newPassword = "NewPassword2026!Secure";
  const DB = passwordChangeDatabase({
    csrfHash: await digestHex(csrfToken),
    storedHash: await passwordHash(currentPassword, "00112233445566778899aabbccddeeff", 150000),
  });
  const request = new Request("https://pc-faster.example/api/v1/account/password", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Cookie": `pcf_session=valid-session; XSRF-TOKEN=${csrfToken}`,
      "X-XSRF-TOKEN": csrfToken,
    },
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  });
  const response = await worker.fetch(request, { DB });
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.success, true);
  assert.ok(DB.writes.some(write => write.sql.startsWith("UPDATE users SET password_hash=?")));
  assert.ok(DB.writes.some(write => write.sql.startsWith("UPDATE user_sessions SET revoked_at=?")));
  const passwordWrite = DB.writes.find(write => write.sql.startsWith("UPDATE users SET password_hash=?"));
  assert.match(passwordWrite.values[0], /^pbkdf2\$210000\$/);
  assert.notEqual(passwordWrite.values[0], newPassword);
  assert.ok(DB.writes.some(write => write.sql.startsWith("INSERT INTO audit_logs") && write.values[1] === "account.password_changed"));
});

test("rejects account password changes when the current password is incorrect", async () => {
  const csrfToken = "a".repeat(48);
  const DB = passwordChangeDatabase({
    csrfHash: await digestHex(csrfToken),
    storedHash: await passwordHash("CorrectCurrentPassword!", "00112233445566778899aabbccddeeff", 150000),
  });
  const request = new Request("https://pc-faster.example/api/v1/account/password", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Cookie": `pcf_session=valid-session; XSRF-TOKEN=${csrfToken}`,
      "X-XSRF-TOKEN": csrfToken,
    },
    body: JSON.stringify({ current_password: "WrongCurrentPassword!", new_password: "NewPassword2026!Secure" }),
  });
  const response = await worker.fetch(request, { DB });
  assert.equal(response.status, 403);
  assert.deepEqual(DB.writes, []);
});
