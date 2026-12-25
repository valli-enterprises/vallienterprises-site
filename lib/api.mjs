// HTTP API for the mini app shop (customer) and the admin page.
// Standard Request -> Response, wired up in server.mjs under /api/*.
import crypto from "node:crypto";
import business from "../config/business.json" with { type: "json" };
import sampleProducts from "../config/products.json" with { type: "json" };
import { blobStore } from "./store.mjs";
import { fetchMiniAppSession, sendText } from "./arattai.mjs";
import {
  cancelOwnOrder,
  createOrder,
  deleteProduct,
  listAllOrders,
  listOrdersForUser,
  listProducts,
  money,
  saveProduct,
  signToken,
  statusMessage,
  updateOrder,
  verifyToken,
} from "./shop.mjs";

// Used only if SESSION_SECRET is not set: sessions then reset on every restart.
const fallbackSecret = crypto.randomBytes(32).toString("hex");

const arattaiConfigured = (env) =>
  Boolean(env.ARATTAI_REFRESH_TOKEN && env.ARATTAI_CLIENT_ID && env.ARATTAI_CLIENT_SECRET && env.ARATTAI_BUSINESS_NUMBER_ID);

export function createApi({
  getStore = () => blobStore(),
  env = process.env,
  fetchImpl = fetch,
  send,
  now = () => new Date(),
} = {}) {
  const secret = env.SESSION_SECRET || fallbackSecret;
  const notify =
    send ??
    (async (userId, text) => {
      if (!arattaiConfigured(env)) return false;
      return sendText(userId, text, env, fetchImpl);
    });

  const allowedOrigins = (env.ALLOWED_ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean);

  function cors(req, headers = {}) {
    const origin = req.headers.get("origin");
    if (origin && allowedOrigins.includes(origin)) {
      headers["Access-Control-Allow-Origin"] = origin;
      headers["Vary"] = "Origin";
      headers["Access-Control-Allow-Headers"] = "authorization, content-type, x-admin-key";
      headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS";
    }
    return headers;
  }

  const reply = (req, data, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: cors(req, { "Content-Type": "application/json", "Cache-Control": "no-store" }),
    });
  const fail = (req, error, status = 400) => reply(req, { error }, status);

  const adminOk = (req) => {
    const key = env.ADMIN_KEY;
    const got = req.headers.get("x-admin-key") || "";
    if (!key || got.length !== key.length) return false;
    return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(key));
  };

  const sessionUser = (req) => {
    const m = /^Bearer (.+)$/.exec(req.headers.get("authorization") || "");
    const p = m && verifyToken(m[1], secret, now().getTime());
    return p ? { id: p.uid, name: p.name, phone: p.phone } : null;
  };

  async function readJson(req) {
    try {
      return await req.json();
    } catch {
      return null;
    }
  }

  return async function handle(req) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "");
    const method = req.method;

    if (method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });

    try {
      // ---------- public ----------
      if (path === "/api/config" && method === "GET") {
        return reply(req, { shopName: business.name, currency: "INR", devMode: env.SHOP_DEV_MODE === "1" });
      }

      if (path === "/api/session" && method === "POST") {
        const body = await readJson(req);
        let user = null;
        if (body?.user_data_key) {
          if (!arattaiConfigured(env)) return fail(req, "Arattai is not configured on the server", 503);
          const s = await fetchMiniAppSession(body.user_data_key, env, fetchImpl);
          if (!s) return fail(req, "This link has expired. Please open the shop again from Arattai.", 401);
          user = { id: String(s.id), name: s.name || "", phone: s.phone || "" };
        } else if (body?.dev_user && env.SHOP_DEV_MODE === "1") {
          const d = body.dev_user;
          if (!d.id) return fail(req, "dev_user.id is required");
          user = { id: String(d.id).slice(0, 40), name: String(d.name || "").slice(0, 80), phone: String(d.phone || "").slice(0, 20) };
        } else {
          return fail(req, "Missing user_data_key", 400);
        }
        const token = signToken({ uid: user.id, name: user.name, phone: user.phone }, secret, now().getTime());
        return reply(req, { token, user });
      }

      if (path === "/api/products" && method === "GET") {
        return reply(req, await listProducts(await getStore()));
      }

      // ---------- customer (needs session) ----------
      if (path === "/api/orders" || path.startsWith("/api/orders/")) {
        const user = sessionUser(req);
        if (!user) return fail(req, "Please open the shop from Arattai to sign in", 401);
        const store = await getStore();

        if (path === "/api/orders" && method === "GET") return reply(req, await listOrdersForUser(store, user.id));

        if (path === "/api/orders" && method === "POST") {
          const body = await readJson(req);
          if (!body) return fail(req, "Invalid JSON");
          const r = await createOrder(store, user, body, now());
          if (r.error) return fail(req, r.error, r.status);
          const o = r.order;
          // Best-effort chat messages; never fail the order because of them.
          notify(o.userId, `Thanks! We received your order ${o.id}.\nTotal: ${money(o.total)}\nPlease pay manually (UPI/cash). We will confirm once payment is received.`).catch(() => {});
          if (env.OWNER_ARATTAI_USER_ID) {
            notify(env.OWNER_ARATTAI_USER_ID, `New order ${o.id}\n${o.name} ${o.phone}\n${o.items.map((i) => `${i.qty} x ${i.name}`).join(", ")}\nTotal: ${money(o.total)}`).catch(() => {});
          }
          return reply(req, o, 201);
        }

        const m = /^\/api\/orders\/([A-Za-z0-9-]+)\/cancel$/.exec(path);
        if (m && method === "POST") {
          const r = await cancelOwnOrder(store, user.id, m[1], now());
          return r.error ? fail(req, r.error, r.status) : reply(req, r.order);
        }
        return fail(req, "Not found", 404);
      }

      // ---------- admin ----------
      if (path.startsWith("/api/admin/")) {
        if (!adminOk(req)) return fail(req, "Unauthorized", 401);
        const store = await getStore();

        if (path === "/api/admin/products" && method === "GET") return reply(req, await listProducts(store));

        if (path === "/api/admin/products" && method === "POST") {
          const body = await readJson(req);
          if (!body) return fail(req, "Invalid JSON");
          const r = await saveProduct(store, body);
          return r.error ? fail(req, r.error, r.status) : reply(req, r.product, 201);
        }

        if (path === "/api/admin/seed" && method === "POST") {
          const existing = await listProducts(store);
          if (existing.length) return fail(req, "Products already exist; delete them first or add products by hand", 409);
          for (const p of sampleProducts) await saveProduct(store, p);
          return reply(req, { added: sampleProducts.length }, 201);
        }

        const pm = /^\/api\/admin\/products\/([A-Za-z0-9_-]+)$/.exec(path);
        if (pm && method === "PUT") {
          const body = await readJson(req);
          if (!body) return fail(req, "Invalid JSON");
          const r = await saveProduct(store, body, pm[1]);
          return r.error ? fail(req, r.error, r.status) : reply(req, r.product);
        }
        if (pm && method === "DELETE") {
          return (await deleteProduct(store, pm[1])) ? reply(req, { deleted: true }) : fail(req, "Product not found", 404);
        }

        if (path === "/api/admin/orders" && method === "GET") return reply(req, await listAllOrders(store));

        const om = /^\/api\/admin\/orders\/([A-Za-z0-9-]+)$/.exec(path);
        if (om && method === "PATCH") {
          const body = await readJson(req);
          if (!body) return fail(req, "Invalid JSON");
          const r = await updateOrder(store, om[1], body, now());
          if (r.error) return fail(req, r.error, r.status);
          let notified = false;
          if (body.notify !== false && (body.status !== undefined || body.paymentStatus !== undefined)) {
            notified = await notify(r.order.userId, statusMessage(r.order)).catch(() => false);
          }
          return reply(req, { order: r.order, notified });
        }
        return fail(req, "Not found", 404);
      }

      return fail(req, "Not found", 404);
    } catch (err) {
      console.error("api error", err);
      return fail(req, "Internal Server Error", 500);
    }
  };
}

export default createApi();
