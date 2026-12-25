import assert from "node:assert/strict";
import { memoryStore } from "../lib/store.mjs";
import { createApi } from "../lib/api.mjs";
import { signToken, verifyToken } from "../lib/shop.mjs";

// --- tokens ---
const t = signToken({ uid: "1" }, "sec", 1000, 5000);
assert.equal(verifyToken(t, "sec", 2000).uid, "1");
assert.equal(verifyToken(t, "other", 2000), null, "wrong secret");
assert.equal(verifyToken(t, "sec", 7000), null, "expired");
assert.equal(verifyToken(t.slice(0, -2) + "xx", "sec", 2000), null, "tampered");
assert.equal(verifyToken("garbage", "sec"), null);

// --- API flow ---
const store = memoryStore();
const sent = [];
const api = createApi({
  getStore: async () => store,
  env: { ADMIN_KEY: "adm", SESSION_SECRET: "sess", SHOP_DEV_MODE: "1", ALLOWED_ORIGIN: "https://shop.example", OWNER_ARATTAI_USER_ID: "owner1" },
  send: async (userId, text) => (sent.push({ userId, text }), true),
  now: () => new Date("2026-12-25T10:00:00Z"),
});

const call = async (method, path, { body, token, admin, origin } = {}) => {
  const headers = {};
  if (body) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  if (admin) headers["x-admin-key"] = admin;
  if (origin) headers.origin = origin;
  const res = await api(new Request(`http://x${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }));
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null, headers: res.headers };
};

// admin auth
assert.equal((await call("GET", "/api/admin/orders")).status, 401);
assert.equal((await call("GET", "/api/admin/orders", { admin: "wrong" })).status, 401);

// products: validation, create, seed refused when products exist
assert.equal((await call("POST", "/api/admin/products", { admin: "adm", body: { name: "", price: 10 } })).status, 400);
assert.equal((await call("POST", "/api/admin/products", { admin: "adm", body: { name: "X", price: -1 } })).status, 400);
assert.equal((await call("POST", "/api/admin/products", { admin: "adm", body: { name: "X", price: 1, image: "javascript:alert(1)" } })).status, 400);
let r = await call("POST", "/api/admin/products", { admin: "adm", body: { name: "Blouse", price: 400, category: "Blouses" } });
assert.equal(r.status, 201);
const blouse = r.json;
r = await call("POST", "/api/admin/products", { admin: "adm", body: { name: "Gown", price: 1500, category: "Dresses", inStock: false } });
const gown = r.json;
assert.equal((await call("POST", "/api/admin/seed", { admin: "adm" })).status, 409);

// public product list
r = await call("GET", "/api/products");
assert.equal(r.json.length, 2);

// customers need a session
assert.equal((await call("GET", "/api/orders")).status, 401);
assert.equal((await call("POST", "/api/session", { body: {} })).status, 400);
r = await call("POST", "/api/session", { body: { dev_user: { id: "u1", name: "Anitha", phone: "9199" } } });
assert.equal(r.status, 200);
const token = r.json.token;

// order validation
assert.equal((await call("POST", "/api/orders", { token, body: { items: [], address: "12 Street" } })).status, 400, "empty cart");
assert.equal((await call("POST", "/api/orders", { token, body: { items: [{ productId: blouse.id, qty: 1 }] } })).status, 400, "no address");
assert.equal((await call("POST", "/api/orders", { token, body: { items: [{ productId: blouse.id, qty: 0 }], address: "12 Street" } })).status, 400, "qty 0");
assert.equal((await call("POST", "/api/orders", { token, body: { items: [{ productId: "nope", qty: 1 }], address: "12 Street" } })).status, 400, "unknown product");
assert.equal((await call("POST", "/api/orders", { token, body: { items: [{ productId: gown.id, qty: 1 }], address: "12 Street" } })).status, 400, "out of stock");

// order: price comes from the server, not the client
r = await call("POST", "/api/orders", {
  token,
  body: { items: [{ productId: blouse.id, qty: 2, price: 1 }, { productId: blouse.id, qty: 1 }], address: "12 Gandhi Street, Chennai", note: "Red" },
});
assert.equal(r.status, 201);
const order = r.json;
assert.equal(order.total, 1200, "2+1 blouses at server price");
assert.equal(order.items.length, 1, "duplicate lines merged");
assert.equal(order.status, "placed");
assert.deepEqual(order.payment, { method: "manual", status: "pending" });
assert.equal(order.name, "Anitha");
assert.match(order.id, /^ORD-\d{6}-[0-9A-F]{4}$/);
await new Promise((res) => setTimeout(res, 10));
assert.ok(sent.some((m) => m.userId === "u1" && m.text.includes(order.id)), "customer got a chat message");
assert.ok(sent.some((m) => m.userId === "owner1"), "owner got a chat message");

// customers only see their own orders
r = await call("GET", "/api/orders", { token });
assert.equal(r.json.length, 1);
const other = (await call("POST", "/api/session", { body: { dev_user: { id: "u2", name: "B" } } })).json.token;
assert.equal((await call("GET", "/api/orders", { token: other })).json.length, 0);
assert.equal((await call("POST", `/api/orders/${order.id}/cancel`, { token: other })).status, 404, "cannot cancel someone else's order");

// admin updates status + payment, customer is notified
sent.length = 0;
r = await call("PATCH", `/api/admin/orders/${order.id}`, { admin: "adm", body: { status: "confirmed", paymentStatus: "paid" } });
assert.equal(r.status, 200);
assert.equal(r.json.order.status, "confirmed");
assert.equal(r.json.order.payment.status, "paid");
assert.equal(r.json.notified, true);
assert.match(sent[0].text, /confirmed/);
assert.equal((await call("PATCH", `/api/admin/orders/${order.id}`, { admin: "adm", body: { status: "flying" } })).status, 400);
assert.equal((await call("PATCH", "/api/admin/orders/NOPE", { admin: "adm", body: { status: "packed" } })).status, 404);

// no notification when disabled
sent.length = 0;
await call("PATCH", `/api/admin/orders/${order.id}`, { admin: "adm", body: { status: "packed", notify: false } });
assert.equal(sent.length, 0);

// customer cannot cancel once confirmed
assert.equal((await call("POST", `/api/orders/${order.id}/cancel`, { token })).status, 409);

// cancel while placed
r = await call("POST", "/api/orders", { token, body: { items: [{ productId: blouse.id, qty: 1 }], address: "12 Gandhi Street" } });
r = await call("POST", `/api/orders/${r.json.id}/cancel`, { token });
assert.equal(r.json.status, "cancelled");

// product edit + delete
r = await call("PUT", `/api/admin/products/${blouse.id}`, { admin: "adm", body: { price: 450 } });
assert.equal(r.json.price, 450);
assert.equal((await call("DELETE", `/api/admin/products/${gown.id}`, { admin: "adm" })).status, 200);
assert.equal((await call("DELETE", `/api/admin/products/${gown.id}`, { admin: "adm" })).status, 404);
assert.equal((await call("GET", "/api/products")).json.length, 1);

// CORS
r = await call("GET", "/api/products", { origin: "https://shop.example" });
assert.equal(r.headers.get("access-control-allow-origin"), "https://shop.example");
r = await call("GET", "/api/products", { origin: "https://evil.example" });
assert.equal(r.headers.get("access-control-allow-origin"), null);
r = await call("OPTIONS", "/api/orders", { origin: "https://shop.example" });
assert.equal(r.status, 204);

// dev login is refused when dev mode is off
const prod = createApi({ getStore: async () => store, env: { SESSION_SECRET: "s" } });
const pr = await prod(new Request("http://x/api/session", { method: "POST", body: JSON.stringify({ dev_user: { id: "u1" } }) }));
assert.equal(pr.status, 400);

console.log("shop tests passed");
