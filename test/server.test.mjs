import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = await mkdtemp(path.join(tmpdir(), "store-"));
process.env.DATA_DIR = dir;
process.env.VERIFY_TOKEN = "tok";
process.env.ADMIN_KEY = "adm";
delete process.env.ARATTAI_WEBHOOK_SECRET;
delete process.env.APP_SECRET;

const { createServer } = await import("../server.mjs");
const { fileStore } = await import("../lib/store.mjs");

// --- fileStore ---
const s = fileStore(dir);
assert.equal(await s.get("lead/1"), null);
await s.set("lead/1", { a: 1 });
await s.set("lead/2", { a: 2 });
await s.set("order/9", { a: 9 });
assert.deepEqual(await s.get("lead/1"), { a: 1 });
assert.deepEqual((await s.list("lead/")).sort(), ["lead/1", "lead/2"]);

// --- server ---
const server = createServer();
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;

assert.equal(await (await fetch(`${base}/health`)).text(), "OK");
assert.equal((await fetch(`${base}/nope`)).status, 404);

// WhatsApp verification (GET)
let r = await fetch(`${base}/.netlify/functions/whatsapp-webhook?hub.mode=subscribe&hub.verify_token=tok&hub.challenge=12345`);
assert.equal(await r.text(), "12345");
r = await fetch(`${base}/webhook?hub.mode=subscribe&hub.verify_token=bad&hub.challenge=1`);
assert.equal(r.status, 403);

// Arattai URL validation (GET)
r = await fetch(`${base}/arattai-webhook?challenge=abc-uuid`);
assert.deepEqual(await r.json(), { challenge: "abc-uuid" });

// Admin auth + reading the file store through the server
r = await fetch(`${base}/admin-api?type=leads`);
assert.equal(r.status, 401);
r = await fetch(`${base}/admin-api?type=leads`, { headers: { "x-admin-key": "adm" } });
assert.equal(r.status, 200);
assert.equal((await r.json()).length, 2);

// POST body reaches the handler (bad JSON -> 400 from the webhook)
r = await fetch(`${base}/arattai-webhook`, { method: "POST", body: "not json" });
assert.equal(r.status, 400);

await new Promise((r) => server.close(r));
await rm(dir, { recursive: true, force: true });
console.log("server tests passed");
