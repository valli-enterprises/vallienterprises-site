import assert from "node:assert/strict";
import crypto from "node:crypto";
import { extractMessages, getAccessToken, resetTokenCache, sendText, validSignature } from "../lib/arattai.mjs";

// --- extractMessages ---
const text = {
  event: "chat.message.received",
  event_time: 1786709296458,
  entity: { content: "Hey There!", user: { name: "Ryan West", id: "970123457" }, type: "text", ack_key: "1763107281836" },
};
let msgs = extractMessages(text, "evt-1");
assert.deepEqual(msgs, [{ id: "evt-1", from: "970123457", name: "Ryan West", type: "text", text: "Hey There!" }]);

const list = {
  event: "chat.message.received",
  entity: { content: { title: "Top variant", message: "XZ+O" }, user: { name: "Ryan", id: "1" }, type: "list_input", ack_key: "9" },
};
msgs = extractMessages(list, "");
assert.equal(msgs[0].type, "interactive");
assert.equal(msgs[0].text, "Top variant");
assert.equal(msgs[0].id, "9");

assert.deepEqual(extractMessages({ event: "chat.message.sent", entity: {} }, "x"), []);
assert.deepEqual(extractMessages({}, "x"), []);

// --- validSignature (Base64 HMAC-SHA256) ---
const body = JSON.stringify(text);
const secret = "s3cret";
const good = "sha256=" + crypto.createHmac("sha256", secret).update(body).digest("base64");
assert.equal(validSignature(body, good, secret), true);
assert.equal(validSignature(body, good.replace(/.$/, "A"), secret), false);
assert.equal(validSignature(body, undefined, secret), false);
assert.equal(validSignature(body, undefined, undefined), true, "no secret configured -> skip");

// --- token refresh + sendText ---
const calls = [];
const fakeFetch = async (url, opts = {}) => {
  calls.push({ url, opts });
  if (String(url).includes("/oauth/v2/token")) {
    return { ok: true, status: 200, json: async () => ({ access_token: "tok123", expires_in: 3600 }) };
  }
  return { ok: true, status: 200, text: async () => "{}" };
};
const env = {
  ARATTAI_CLIENT_ID: "cid",
  ARATTAI_CLIENT_SECRET: "csecret",
  ARATTAI_REFRESH_TOKEN: "rtok",
  ARATTAI_COMPANY_ID: "comp1",
  ARATTAI_BUSINESS_NUMBER_ID: "num1",
};
resetTokenCache();
assert.equal(await getAccessToken(env, fakeFetch, 1000), "tok123");
assert.equal(await getAccessToken(env, fakeFetch, 2000), "tok123");
assert.equal(calls.length, 1, "token cached");
assert.match(calls[0].url, /grant_type=refresh_token/);

assert.equal(await sendText("970123457", "Hello", env, fakeFetch), true);
const send = calls.at(-1);
assert.equal(send.url, "https://business.arattai.in/api/v1/messages");
assert.equal(send.opts.headers.Authorization, "Bearer tok123");
assert.equal(send.opts.headers["Arattai-CompanyId"], "comp1");
assert.equal(send.opts.headers["Arattai-BusinessNumberId"], "num1");
assert.deepEqual(JSON.parse(send.opts.body), {
  category: "display",
  type: "text",
  user_id: "970123457",
  content: { body: "Hello" },
});

console.log("arattai tests passed");
