import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleMessage } from "../lib/bot.mjs";
import { memoryStore } from "../lib/store.mjs";
import { extractMessages } from "../lib/whatsapp.mjs";

const business = JSON.parse(readFileSync(new URL("../config/business.json", import.meta.url)));
const store = memoryStore();
const owner = [];
const notifyOwner = async (t) => owner.push(t);
const now = new Date("2026-12-23T10:00:00");
let n = 0;
const say = async (text, from = "919999900001", name = "Anitha") =>
  (await handleMessage({ msg: { id: `m${++n}`, from, name, type: "text", text }, business, store, notifyOwner, now })).join("\n");

let r = await say("Hi");
assert.match(r, /Welcome to \*Valli Boutique\*/);
assert.ok((await store.get("lead/919999900001")).name === "Anitha", "lead captured");

r = await say("1");
assert.match(r, /Blouses/);
assert.match(r, /Rs\. 400/);

r = await say("what is the price for gown");
assert.match(r, /Gown stitching/);

r = await say("how long will it take");
assert.match(r, /5-7 days/);

r = await say("2");
assert.match(r, /Which service/);
r = await say("1");
assert.match(r, /Which date/);
r = await say("blah");
assert.match(r, /couldn't understand/);
r = await say("tomorrow");
assert.match(r, /Choose a time/);
r = await say("2");
assert.match(r, /appointment request is noted/);
assert.match(r, /12:00 PM/);
assert.equal((await store.list("appointment/")).length, 1);
assert.match(owner.at(-1), /New appointment request/);

await store.set("order/1023", { id: "1023", phone: "919999900001", item: "Designer blouse", status: "Ready for pickup", eta: "26 Dec" });
r = await say("order status");
assert.match(r, /order number/);
r = await say("1023");
assert.match(r, /Ready for pickup/);

r = await say("status 1023", "919999900002");
assert.match(r, /order number/, "other customers cannot see someone else's order");

r = await say("5");
assert.match(r, /type your message/);
r = await say("Please call me about bridal blouse");
assert.match(r, /owner has been informed/);
assert.match(owner.at(-1), /bridal blouse/);

r = await say("xyzzy unknown thing");
assert.match(r, /owner will reply soon/);
assert.match(owner.at(-1), /Unanswered question/);

r = await say("hello");
assert.match(r, /Welcome/);

const msgs = extractMessages({
  entry: [{ changes: [{ value: { contacts: [{ wa_id: "9199", profile: { name: "Z" } }], messages: [{ id: "x", from: "9199", type: "text", text: { body: "hi" } }] } }] }],
});
assert.deepEqual(msgs, [{ id: "x", from: "9199", name: "Z", type: "text", text: "hi" }]);

// Replies built from the shop catalogue
{
  const products = JSON.parse(readFileSync(new URL("../config/products.json", import.meta.url)));
  const shopUrl = "https://shop.example/shop.html";
  const s2 = memoryStore();
  const ask = async (text) =>
    (await handleMessage({ msg: { id: `p-${text}`, from: "919999900009", name: "Z", type: "text", text }, business, store: s2, products, shopUrl, now })).join("\n");
  let q = await ask("hi");
  assert.match(q, /Welcome/);
  assert.match(q, /shop\.example/);
  q = await ask("1");
  assert.match(q, /Designer blouse stitching: Rs\. 800/);
  assert.match(q, /shop\.example/);
  q = await ask("designer blouse stitching");
  assert.match(q, /Price: Rs\. 800/);
}

console.log("All tests passed");

assert.doesNotMatch(await say("which fabric price", "919999900003"), /Welcome/);
