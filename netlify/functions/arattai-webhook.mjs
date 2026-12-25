import business from "../../config/business.json" with { type: "json" };
import { handleMessage } from "../../lib/bot.mjs";
import { blobStore } from "../../lib/store.mjs";
import { extractMessages, sendText, validSignature } from "../../lib/arattai.mjs";
import { aiReply } from "../../lib/ai.mjs";
import { listProducts } from "../../lib/shop.mjs";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

export default async (req) => {
  const url = new URL(req.url);

  // Webhook URL validation: Arattai sends GET ?challenge=<uuid> and expects {"challenge": "<uuid>"}.
  if (req.method === "GET") {
    const challenge = url.searchParams.get("challenge");
    if (!challenge) return json({ error: "Missing challenge" }, 400);
    return json({ challenge });
  }

  if (req.method !== "POST") return new Response("Method Not Allowed", { status: 405 });

  const raw = await req.text();
  const sig = req.headers.get("x-hub-signature-256");
  if (!validSignature(raw, sig, process.env.ARATTAI_WEBHOOK_SECRET)) {
    return new Response("Invalid signature", { status: 401 });
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  const eventId = req.headers.get("x-arattai-eventid") || "";
  const store = await blobStore();

  // Optional owner alerts: the owner's Arattai user id (not a phone number).
  const ownerId = process.env.OWNER_ARATTAI_USER_ID;
  const notifyOwner = ownerId ? (text) => sendText(ownerId, text) : undefined;

  // Live shop catalogue (products added in the admin page) and the mini app link.
  const products = (await listProducts(store)).filter((p) => p.name);
  const shopUrl = process.env.SHOP_URL || "";

  for (const msg of extractMessages(payload, eventId)) {
    if (await store.get(`seen/arattai/${msg.id}`)) continue;
    await store.set(`seen/arattai/${msg.id}`, { at: Date.now() });
    try {
      const replies = await handleMessage({
        msg,
        business,
        store,
        notifyOwner,
        products,
        shopUrl,
        ai: (text) => aiReply({ business, text }),
      });
      for (const r of replies) await sendText(msg.from, r);
    } catch (err) {
      console.error("arattai handler error", err);
    }
  }

  return new Response("OK", { status: 200 });
};
