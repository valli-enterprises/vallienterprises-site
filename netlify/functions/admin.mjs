import { blobStore } from "../../lib/store.mjs";
import { sendText } from "../../lib/whatsapp.mjs";
import { orderText } from "../../lib/bot.mjs";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data, null, 2), { status, headers: { "Content-Type": "application/json" } });

export default async (req) => {
  const key = process.env.ADMIN_KEY;
  if (!key || req.headers.get("x-admin-key") !== key) return json({ error: "Unauthorized" }, 401);

  const store = await blobStore();
  const url = new URL(req.url);

  if (req.method === "GET") {
    const type = url.searchParams.get("type") || "leads";
    const prefix = { leads: "lead/", appointments: "appointment/", orders: "order/" }[type];
    if (!prefix) return json({ error: "type must be leads, appointments or orders" }, 400);
    const keys = await store.list(prefix);
    const items = await Promise.all(keys.map((k) => store.get(k)));
    return json(items);
  }

  if (req.method === "POST") {
    const body = await req.json();
    if (body.kind === "order") {
      if (!body.id || !body.status) return json({ error: "id and status are required" }, 400);
      const id = String(body.id).toUpperCase();
      const existing = (await store.get(`order/${id}`)) ?? {};
      const order = { ...existing, id, phone: body.phone ?? existing.phone, item: body.item ?? existing.item, eta: body.eta ?? existing.eta, status: body.status, updatedAt: new Date().toISOString() };
      await store.set(`order/${id}`, order);
      let notified = false;
      if (body.notify && order.phone) notified = await sendText(order.phone, `Update on your order\n${orderText(order)}`);
      return json({ order, notified });
    }
    if (body.kind === "appointment") {
      const appt = await store.get(`appointment/${body.id}`);
      if (!appt) return json({ error: "Not found" }, 404);
      appt.status = body.status || appt.status;
      await store.set(`appointment/${appt.id}`, appt);
      let notified = false;
      if (body.notify) notified = await sendText(appt.phone, `Your appointment ${appt.id} (${appt.service}, ${appt.date} ${appt.time}) is *${appt.status}*.`);
      return json({ appt, notified });
    }
    return json({ error: "kind must be order or appointment" }, 400);
  }

  return json({ error: "Method not allowed" }, 405);
};
