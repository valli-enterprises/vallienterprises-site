export async function aiReply({ business, text, env = process.env, fetchImpl = fetch }) {
  if (!env.AI_API_KEY) return null;
  const base = env.AI_BASE_URL || "https://api.openai.com/v1";
  const system =
    `You are the WhatsApp assistant for ${business.name}, a ${business.type} business. ` +
    `Answer briefly (under 60 words) and politely using ONLY these facts. If unsure, say the owner will reply soon.\n` +
    `Hours: ${business.hours}\nAddress: ${business.address}\n` +
    `Services: ${business.services.join(", ")}\n` +
    `Prices: ${business.catalog.map((c) => c.items.map((i) => `${i.name} ${i.price}`).join("; ")).join("; ")}\n` +
    `FAQs: ${business.faqs.map((f) => f.answer).join(" ")}`;
  try {
    const res = await fetchImpl(`${base}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.AI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: env.AI_MODEL || "gpt-4o-mini",
        messages: [{ role: "system", content: system }, { role: "user", content: text }],
        max_tokens: 200,
        temperature: 0.3,
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  }
}
