const MENU =
  "1. Catalogue & prices\n2. Book an appointment\n3. Order status\n4. Shop timings & location\n5. Talk to the owner\n\nReply with a number or just type your question.";

const has = (text, words) => words.some((w) => text.includes(w));

export function menuText(business, shopUrl) {
  let out = `${business.greeting}\n\n${MENU}`;
  if (shopUrl) out += `\n\nBrowse and order in the shop app: ${shopUrl}`;
  return out;
}

const rs = (n) => `Rs. ${Number(n).toLocaleString("en-IN")}`;

/** Product list from the shop catalogue (config/products.json or admin page). */
export function productsText(products, shopUrl) {
  const byCat = new Map();
  for (const p of products) {
    if (!byCat.has(p.category)) byCat.set(p.category, []);
    byCat.get(p.category).push(p);
  }
  const blocks = [...byCat].map(
    ([cat, items]) =>
      `*${cat}*\n` + items.map((p) => `- ${p.name}: ${rs(p.price)}${p.inStock ? "" : " (out of stock)"}`).join("\n"),
  );
  let out = blocks.join("\n\n");
  out += "\n\nType a product name to see its details.";
  if (shopUrl) out += `\nOrder in the shop app: ${shopUrl}`;
  return out;
}

export function productDetailText(p, shopUrl) {
  let out = `*${p.name}*\nPrice: ${rs(p.price)}\nCategory: ${p.category}`;
  if (p.description) out += `\n${p.description}`;
  if (!p.inStock) out += "\nCurrently out of stock.";
  if (shopUrl) out += `\n\nOrder in the shop app: ${shopUrl}`;
  return out;
}

function findProduct(products, text) {
  const t = text.trim().toLowerCase();
  if (t.length < 4) return null;
  return products.find((p) => t.includes(p.name.toLowerCase())) ?? products.find((p) => p.name.toLowerCase().includes(t)) ?? null;
}

export function catalogText(business) {
  const lines = business.catalog.map(
    (c) => `*${c.category}*\n` + c.items.map((i) => `- ${i.name}: ${i.price}`).join("\n"),
  );
  let out = lines.join("\n\n");
  if (business.catalogLink) out += `\n\nFull catalogue: ${business.catalogLink}`;
  return out + "\n\nReply *2* to book an appointment.";
}

function detectIntent(text) {
  const t = text.trim().toLowerCase();
  if (/^(cancel|stop|menu|start)$/.test(t) || /^(hi+|hello|hey|hai|namaste|vanakkam)\b[\s!.]*\w{0,12}[!.]*$/.test(t)) return "menu";
  if (t === "1" || has(t, ["catalog", "catalogue", "price", "rate", "cost", "how much", "design"])) return "catalog";
  if (t === "2" || has(t, ["appointment", "book", "visit", "slot", "fitting"])) return "book";
  if (t === "3" || has(t, ["order status", "my order", "status", "track", "ready"])) return "order";
  if (t === "4" || has(t, ["timing", "hours", "open", "close", "address", "location", "where"])) return "info";
  if (t === "5" || has(t, ["owner", "human", "call me", "speak", "talk to"])) return "human";
  return null;
}

function parseDate(text, now = new Date()) {
  const t = text.trim().toLowerCase();
  const d = new Date(now);
  if (t === "today") return d;
  if (t === "tomorrow") {
    d.setDate(d.getDate() + 1);
    return d;
  }
  const m = t.match(/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?$/);
  if (m) {
    const day = +m[1];
    const month = +m[2] - 1;
    let year = m[3] ? +m[3] : now.getFullYear();
    if (year < 100) year += 2000;
    const parsed = new Date(year, month, day);
    if (parsed.getMonth() === month && parsed.getDate() === day) return parsed;
  }
  return null;
}

const fmtDate = (d) =>
  d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

export async function handleMessage({ msg, business, store, notifyOwner, ai, products, shopUrl, now = new Date() }) {
  const phone = msg.from;
  const text = (msg.text || "").trim();
  const replies = [];

  const sessionKey = `session/${phone}`;
  const session = (await store.get(sessionKey)) ?? { step: null, data: {} };

  let lead = await store.get(`lead/${phone}`);
  lead = lead ?? { phone, name: msg.name || "", firstSeen: now.toISOString(), messages: 0 };
  if (msg.name && !lead.name) lead.name = msg.name;
  lead.messages += 1;
  lead.lastSeen = now.toISOString();
  lead.lastMessage = text.slice(0, 200);

  const done = async () => {
    await store.set(sessionKey, session);
    await store.set(`lead/${phone}`, lead);
    return replies;
  };

  if (msg.type !== "text" && msg.type !== "interactive") {
    replies.push("Thanks! I can read text messages only. Please type your message, or reply *menu* to see options.");
    return done();
  }

  const intent = detectIntent(text);

  if (intent === "menu") {
    session.step = null;
    session.data = {};
    replies.push(menuText(business, shopUrl));
    return done();
  }

  if (session.step === "book_service") {
    const n = parseInt(text, 10);
    const service = business.services[n - 1] ?? business.services.find((s) => s.toLowerCase() === text.toLowerCase());
    if (!service) {
      replies.push("Please reply with a service number from the list, or *cancel*.");
      return done();
    }
    session.data.service = service;
    session.step = "book_date";
    replies.push("Which date would you like? Reply *today*, *tomorrow*, or a date like *25/12*.");
    return done();
  }

  if (session.step === "book_date") {
    const d = parseDate(text, now);
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (!d || d < startOfToday) {
      replies.push("Sorry, I couldn't understand that date. Please reply like *tomorrow* or *25/12*.");
      return done();
    }
    session.data.date = d.toISOString().slice(0, 10);
    session.data.dateLabel = fmtDate(d);
    session.step = "book_time";
    replies.push(
      "Choose a time:\n" + business.timeSlots.map((s, i) => `${i + 1}. ${s}`).join("\n") + "\n\nReply with the number.",
    );
    return done();
  }

  if (session.step === "book_time") {
    const n = parseInt(text, 10);
    const slot = business.timeSlots[n - 1];
    if (!slot) {
      replies.push("Please reply with a time slot number from the list, or *cancel*.");
      return done();
    }
    const booking = {
      id: `A${Date.now().toString(36).toUpperCase()}`,
      phone,
      name: lead.name,
      service: session.data.service,
      date: session.data.date,
      time: slot,
      status: "pending",
      createdAt: now.toISOString(),
    };
    await store.set(`appointment/${booking.id}`, booking);
    session.step = null;
    session.data = {};
    lead.interest = booking.service;
    replies.push(
      `Your appointment request is noted:\n*${booking.service}*\n${fmtDate(new Date(booking.date))}, ${slot}\nRef: ${booking.id}\n\nWe will confirm shortly. Reply *menu* for more options.`,
    );
    await notifyOwner?.(
      `New appointment request\n${booking.service}\n${booking.date} ${slot}\nCustomer: ${lead.name || "-"} (+${phone})\nRef: ${booking.id}`,
    );
    return done();
  }

  if (session.step === "order_lookup") {
    const id = text.replace(/[^a-z0-9-]/gi, "").toUpperCase();
    const order = id ? await store.get(`order/${id}`) : null;
    if (order && (order.phone === phone || !order.phone)) {
      session.step = null;
      replies.push(orderText(order));
    } else {
      replies.push("I couldn't find that order number. Please check it and try again, or reply *5* to talk to the owner, or *cancel*.");
    }
    return done();
  }

  if (session.step === "human_message") {
    session.step = null;
    lead.needsFollowUp = true;
    replies.push("Thank you. The owner has been informed and will reply to you soon.");
    await notifyOwner?.(`Customer wants to talk\n${lead.name || "-"} (+${phone})\nMessage: ${text}`);
    return done();
  }

  const product = products?.length ? findProduct(products, text) : null;
  if (product) {
    lead.interest = product.name;
    replies.push(productDetailText(product, shopUrl));
    return done();
  }

  if (intent === "catalog") {
    lead.interest = lead.interest || "catalogue";
    replies.push(products?.length ? productsText(products, shopUrl) : catalogText(business));
    return done();
  }

  if (intent === "book") {
    session.step = "book_service";
    replies.push(
      "Let's book your appointment. Which service?\n" +
        business.services.map((s, i) => `${i + 1}. ${s}`).join("\n") +
        "\n\nReply with the number.",
    );
    return done();
  }

  if (intent === "order") {
    const inline = text.match(/\b([a-z]{0,3}-?\d{3,})\b/i);
    const order = inline ? await store.get(`order/${inline[1].toUpperCase()}`) : null;
    if (order && (order.phone === phone || !order.phone)) {
      replies.push(orderText(order));
    } else {
      session.step = "order_lookup";
      replies.push("Please send your order number (for example *1023*).");
    }
    return done();
  }

  if (intent === "info") {
    replies.push(`*${business.name}*\nTimings: ${business.hours}\nAddress: ${business.address}\nMap: ${business.mapLink}`);
    return done();
  }

  if (intent === "human") {
    session.step = "human_message";
    replies.push("Sure. Please type your message for the owner and we will get back to you.");
    return done();
  }

  const lower = text.toLowerCase();
  const faq = business.faqs.find((f) => f.keywords.some((k) => lower.includes(k)));
  if (faq) {
    replies.push(faq.answer);
    return done();
  }

  const answer = await ai?.(text);
  if (answer) {
    replies.push(answer);
    return done();
  }

  lead.needsFollowUp = true;
  replies.push("Thanks for your message. The owner will reply soon. Meanwhile, reply *menu* to see what I can help with.");
  await notifyOwner?.(`Unanswered question\n${lead.name || "-"} (+${phone})\n"${text}"`);
  return done();
}

export function orderText(order) {
  let out = `Order *${order.id}*${order.item ? ` (${order.item})` : ""}\nStatus: *${order.status}*`;
  if (order.eta) out += `\nExpected: ${order.eta}`;
  return out;
}
