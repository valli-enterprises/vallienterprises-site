import crypto from "node:crypto";
import business from "../../config/business.json" with { type: "json" };
import { handleMessage } from "../../lib/bot.mjs";
import { blobStore } from "../../lib/store.mjs";
import { extractMessages, sendText } from "../../lib/whatsapp.mjs";
import { aiReply } from "../../lib/ai.mjs";

function validSignature(req, raw) {
  const secret = process.env.APP_SECRET;
  if (!secret) return true;
  const sig = req.headers.get("x-hub-signature-256") || "";
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex");
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

export default async (req) => {
  const url = new URL(req.url);

  if (req.method === "GET") {
    const token = process.env.VERIFY_TOKEN;
    if (url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === token) {
      return new Response(url.searchParams.get("hub.challenge"), { status: 200 });
    }
    return new Response("Forbidden", { status: 403 });
  }

  if (req.method !== "POST") return new Response("Method Not Allowed", { status: 405 });

  const raw = await req.text();
  if (!validSignature(req, raw)) return new Response("Invalid signature", { status: 401 });

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  const store = await blobStore();
  const notifyOwner = process.env.OWNER_PHONE
    ? (text) => sendText(process.env.OWNER_PHONE, text)
    : undefined;

  for (const msg of extractMessages(payload)) {
    if (await store.get(`seen/${msg.id}`)) continue;
    await store.set(`seen/${msg.id}`, { at: Date.now() });
    try {
      const replies = await handleMessage({
        msg,
        business,
        store,
        notifyOwner,
        ai: (text) => aiReply({ business, text }),
      });
      for (const r of replies) await sendText(msg.from, r);
    } catch (err) {
      console.error("handler error", err);
    }
  }
  return new Response("OK", { status: 200 });
};
