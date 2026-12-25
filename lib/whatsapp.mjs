const GRAPH = "https://graph.facebook.com/v21.0";

export async function sendText(to, body, env = process.env, fetchImpl = fetch) {
  const res = await fetchImpl(`${GRAPH}/${env.PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body, preview_url: true },
    }),
  });
  if (!res.ok) {
    console.error("WhatsApp send failed", res.status, await res.text());
  }
  return res.ok;
}

export function extractMessages(payload) {
  const out = [];
  for (const entry of payload?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value ?? {};
      const names = {};
      for (const c of value.contacts ?? []) names[c.wa_id] = c.profile?.name;
      for (const m of value.messages ?? []) {
        let text = "";
        if (m.type === "text") text = m.text?.body ?? "";
        else if (m.type === "interactive")
          text = m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "";
        out.push({ id: m.id, from: m.from, name: names[m.from] ?? "", type: m.type, text });
      }
    }
  }
  return out;
}
