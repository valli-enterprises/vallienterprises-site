// Catalog + order logic for the mini app shop. Storage-agnostic: works with any
// store that has get/set/list (see lib/store.mjs).
import crypto from "node:crypto";

export const ORDER_STATUSES = ["placed", "confirmed", "packed", "shipped", "delivered", "cancelled"];
export const PAYMENT_STATUSES = ["pending", "paid"];

const MAX_LINES = 30;
const MAX_QTY = 20;

const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// ---------- session tokens (HMAC-signed, stateless) ----------

const b64u = (buf) => Buffer.from(buf).toString("base64url");

export function signToken(payload, secret, now = Date.now(), ttlMs = 12 * 60 * 60 * 1000) {
  const body = b64u(JSON.stringify({ ...payload, exp: now + ttlMs }));
  const sig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyToken(token, secret, now = Date.now()) {
  if (typeof token !== "string") return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return payload.exp > now ? payload : null;
  } catch {
    return null;
  }
}

// ---------- products ----------

export function cleanProduct(input, existing = {}) {
  const name = str(input.name ?? existing.name, 120);
  const price = Number(input.price ?? existing.price);
  if (!name) return { error: "name is required" };
  if (!Number.isFinite(price) || price < 0 || price > 10_000_000) return { error: "price must be a number >= 0" };
  const image = str(input.image ?? existing.image ?? "", 500);
  if (image && !/^(https:\/\/|\/)/.test(image)) return { error: "image must be an https URL or a path starting with /" };
  return {
    product: {
      id: existing.id,
      name,
      price: Math.round(price * 100) / 100,
      category: str(input.category ?? existing.category ?? "General", 60) || "General",
      description: str(input.description ?? existing.description ?? "", 500),
      image,
      inStock: input.inStock === undefined ? (existing.inStock ?? true) : Boolean(input.inStock),
    },
  };
}

export async function listProducts(store) {
  const keys = await store.list("product/");
  const items = (await Promise.all(keys.map((k) => store.get(k)))).filter(Boolean);
  return items.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

export async function saveProduct(store, input, id) {
  const existing = id ? await store.get(`product/${id}`) : null;
  if (id && !existing) return { error: "Product not found", status: 404 };
  const { product, error } = cleanProduct(input, existing ?? {});
  if (error) return { error, status: 400 };
  product.id = existing?.id ?? `p${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
  await store.set(`product/${product.id}`, product);
  return { product };
}

export async function deleteProduct(store, id) {
  if (!(await store.get(`product/${id}`))) return false;
  // The store has no delete; a null value makes it disappear from lists and lookups.
  await store.set(`product/${id}`, null);
  return true;
}

// ---------- orders ----------

const newOrderId = (now) => {
  const d = now.toISOString().slice(2, 10).replace(/-/g, "");
  return `ORD-${d}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
};

export async function createOrder(store, user, body, now = new Date()) {
  const lines = Array.isArray(body?.items) ? body.items : [];
  if (!lines.length) return { error: "Your cart is empty", status: 400 };
  if (lines.length > MAX_LINES) return { error: "Too many items in one order", status: 400 };

  const address = str(body.address, 300);
  if (address.length < 5) return { error: "Please enter a delivery address", status: 400 };

  const merged = new Map();
  for (const l of lines) {
    const qty = Math.floor(Number(l?.qty));
    const productId = str(l?.productId, 80);
    if (!productId || !Number.isFinite(qty) || qty < 1 || qty > MAX_QTY) {
      return { error: `Quantity must be between 1 and ${MAX_QTY}`, status: 400 };
    }
    merged.set(productId, (merged.get(productId) ?? 0) + qty);
  }

  const items = [];
  for (const [productId, qty] of merged) {
    const p = await store.get(`product/${productId}`);
    if (!p) return { error: "A product in your cart is no longer available", status: 400 };
    if (!p.inStock) return { error: `${p.name} is out of stock`, status: 400 };
    if (qty > MAX_QTY) return { error: `Quantity must be between 1 and ${MAX_QTY}`, status: 400 };
    items.push({ productId, name: p.name, price: p.price, qty });
  }

  const total = Math.round(items.reduce((s, i) => s + i.price * i.qty, 0) * 100) / 100;
  let id = newOrderId(now);
  while (await store.get(`shoporder/${id}`)) id = newOrderId(now);

  const order = {
    id,
    userId: String(user.id),
    name: str(body.name, 80) || user.name || "",
    phone: str(body.phone, 20) || user.phone || "",
    address,
    note: str(body.note, 300),
    items,
    total,
    status: "placed",
    payment: { method: "manual", status: "pending" },
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    history: [{ at: now.toISOString(), event: "placed" }],
  };
  await store.set(`shoporder/${id}`, order);
  return { order };
}

async function loadOrders(store) {
  const keys = await store.list("shoporder/");
  const orders = (await Promise.all(keys.map((k) => store.get(k)))).filter(Boolean);
  return orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listOrdersForUser(store, userId) {
  return (await loadOrders(store)).filter((o) => o.userId === String(userId));
}

export const listAllOrders = loadOrders;

export async function cancelOwnOrder(store, userId, id, now = new Date()) {
  const order = await store.get(`shoporder/${id}`);
  if (!order || order.userId !== String(userId)) return { error: "Order not found", status: 404 };
  if (order.status !== "placed") return { error: "This order can no longer be cancelled here. Please contact the shop.", status: 409 };
  order.status = "cancelled";
  order.updatedAt = now.toISOString();
  order.history.push({ at: order.updatedAt, event: "cancelled", by: "customer" });
  await store.set(`shoporder/${id}`, order);
  return { order };
}

export async function updateOrder(store, id, patch, now = new Date()) {
  const order = await store.get(`shoporder/${id}`);
  if (!order) return { error: "Order not found", status: 404 };

  if (patch.status !== undefined) {
    if (!ORDER_STATUSES.includes(patch.status)) return { error: `status must be one of ${ORDER_STATUSES.join(", ")}`, status: 400 };
    if (patch.status !== order.status) {
      order.status = patch.status;
      order.history.push({ at: now.toISOString(), event: patch.status, by: "admin" });
    }
  }
  if (patch.paymentStatus !== undefined) {
    if (!PAYMENT_STATUSES.includes(patch.paymentStatus)) return { error: "paymentStatus must be pending or paid", status: 400 };
    if (patch.paymentStatus !== order.payment.status) {
      order.payment.status = patch.paymentStatus;
      order.history.push({ at: now.toISOString(), event: `payment ${patch.paymentStatus}`, by: "admin" });
    }
  }
  if (patch.adminNote !== undefined) order.adminNote = str(patch.adminNote, 300);
  order.updatedAt = now.toISOString();
  await store.set(`shoporder/${id}`, order);
  return { order };
}

export const money = (n) => `Rs. ${Number(n).toLocaleString("en-IN")}`;

export function statusMessage(order) {
  const pay = order.payment.status === "paid" ? "Payment received" : "Payment pending";
  return `Update on your order ${order.id}\nStatus: ${order.status}\nTotal: ${money(order.total)} (${pay})`;
}
