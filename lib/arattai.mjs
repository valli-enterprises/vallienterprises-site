// Arattai Business Platform helpers: OAuth token refresh, sending conversational
// messages, parsing webhook events and verifying webhook signatures.
// Docs: https://www.arattaibusiness.in/business-platform/developers/introduction/
import crypto from "node:crypto";

const ACCOUNTS = "https://accounts.arattai.in";
const API = "https://business.arattai.in/api/v1";

let cached = { token: null, expiresAt: 0 };

/** Get a 1-hour access token using the long-lived refresh token (cached in memory). */
export async function getAccessToken(env = process.env, fetchImpl = fetch, now = Date.now()) {
  if (cached.token && now < cached.expiresAt - 60_000) return cached.token;

  const params = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: env.ARATTAI_REFRESH_TOKEN ?? "",
    client_id: env.ARATTAI_CLIENT_ID ?? "",
    client_secret: env.ARATTAI_CLIENT_SECRET ?? "",
  });
  const res = await fetchImpl(`${ACCOUNTS}/oauth/v2/token?${params}`, { method: "POST" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    console.error("Arattai token refresh failed", res.status, JSON.stringify({ error: data.error }));
    throw new Error("Arattai token refresh failed");
  }
  const ttl = Number(data.expires_in) > 0 ? Number(data.expires_in) : 3600;
  // Some Zoho-style APIs return expires_in in ms, others in seconds.
  const ttlMs = ttl > 100_000 ? ttl : ttl * 1000;
  cached = { token: data.access_token, expiresAt: now + ttlMs };
  return cached.token;
}

export function resetTokenCache() {
  cached = { token: null, expiresAt: 0 };
}

/** Send a plain text (display layout) message to an Arattai user inside the service window. */
export async function sendText(userId, body, env = process.env, fetchImpl = fetch) {
  const token = await getAccessToken(env, fetchImpl);
  const res = await fetchImpl(`${API}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Arattai-CompanyId": env.ARATTAI_COMPANY_ID ?? "",
      "Arattai-BusinessNumberId": env.ARATTAI_BUSINESS_NUMBER_ID ?? "",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      category: "display",
      type: "text",
      user_id: String(userId),
      content: { body: String(body).slice(0, 2000) },
    }),
  });
  if (!res.ok) {
    console.error("Arattai send failed", res.status, await res.text());
  }
  return res.ok;
}

/**
 * Exchange the one-time `user_data_key` (passed to a mini app's URL) for the customer's
 * details. The key works once and expires after 1 minute. Needs scope customerdata.READ.
 * Returns { id, name, phone, businessnumber_id, custom_info?, source } or null.
 */
export async function fetchMiniAppSession(key, env = process.env, fetchImpl = fetch) {
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(String(key ?? ""))) return null;
  const token = await getAccessToken(env, fetchImpl);
  const res = await fetchImpl(`${API}/miniappsessions/${encodeURIComponent(key)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const body = await res.json().catch(() => null);
  return body?.data?.id ? body.data : null;
}

/**
 * Turn an Arattai webhook envelope into the message shape the bot understands:
 * { id, from, name, type: "text" | "interactive" | <other>, text }
 * Only "chat.message.received" events produce messages.
 */
export function extractMessages(payload, eventId) {
  if (payload?.event !== "chat.message.received") return [];
  const e = payload.entity ?? {};
  const from = e.user?.id;
  if (!from) return [];

  let type = e.type;
  let text = "";
  if (e.type === "text") {
    text = typeof e.content === "string" ? e.content : (e.content?.message ?? "");
  } else if (e.type === "list_input") {
    type = "interactive";
    text = e.content?.title ?? e.content?.message ?? "";
  }

  return [
    {
      id: eventId || e.id || e.ack_key || `${from}-${payload.event_time}`,
      from: String(from),
      name: e.user?.name ?? "",
      type,
      text,
    },
  ];
}

/**
 * Verify X-Hub-Signature-256: "sha256=<base64 HMAC-SHA256 of the raw body>".
 * Arattai sends the header only when a secret key is configured on the webhook.
 */
export function validSignature(rawBody, header, secret) {
  if (!secret) return true;
  if (!header) return false;
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(rawBody).digest("base64");
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
