// Plain Node HTTP server that exposes the webhook/admin handlers and the shop API.
// Runs anywhere Node 18+ runs (Zoho Catalyst AppSail, Hostinger Node, a VPS, your PC).
// Handlers use the standard Request/Response API, so no framework is needed.
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import whatsappWebhook from "./netlify/functions/whatsapp-webhook.mjs";
import arattaiWebhook from "./netlify/functions/arattai-webhook.mjs";
import admin from "./netlify/functions/admin.mjs";
import api from "./lib/api.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));

const routes = new Map([
  // Original paths (kept so an existing Meta callback URL keeps working)
  ["/.netlify/functions/whatsapp-webhook", whatsappWebhook],
  ["/.netlify/functions/arattai-webhook", arattaiWebhook],
  ["/.netlify/functions/admin", admin],
  // Short paths
  ["/webhook", whatsappWebhook],
  ["/whatsapp-webhook", whatsappWebhook],
  ["/arattai-webhook", arattaiWebhook],
  ["/admin-api", admin],
]);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

// Serves the static pages from app/ (handy locally; in production Slate serves them).
async function serveStatic(pathname, res) {
  const dir = path.join(root, process.env.STATIC_DIR || "app");
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith("/")) rel += "index.html";
  const file = path.normalize(path.join(dir, rel));
  if (file !== dir && !file.startsWith(dir + path.sep)) return false; // no path traversal
  try {
    if (!(await stat(file)).isFile()) return false;
    const data = await readFile(file);
    res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream" });
    res.end(data);
    return true;
  } catch {
    return false;
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > 1_000_000) {
        reject(new Error("Body too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      const pathname = url.pathname.replace(/\/+$/, "") || "/";

      if (pathname === "/health") {
        res.writeHead(200, { "Content-Type": "text/plain" });
        return res.end("OK");
      }

      const handler = pathname.startsWith("/api/") ? api : routes.get(pathname);
      if (!handler) {
        if (["GET", "HEAD"].includes(req.method) && process.env.SERVE_STATIC !== "0") {
          if (await serveStatic(url.pathname, res)) return;
        }
        res.writeHead(404, { "Content-Type": "text/plain" });
        return res.end("Not found");
      }

      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (Array.isArray(v)) v.forEach((x) => headers.append(k, x));
        else if (v !== undefined) headers.set(k, v);
      }
      const hasBody = !["GET", "HEAD", "OPTIONS"].includes(req.method);
      const request = new Request(url, {
        method: req.method,
        headers,
        body: hasBody ? await readBody(req) : undefined,
      });

      const response = await handler(request);
      const out = {};
      response.headers.forEach((v, k) => (out[k] = v));
      res.writeHead(response.status, out);
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (err) {
      console.error("server error", err);
      if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain" });
      res.end("Internal Server Error");
    }
  });
}

// Start only when run directly (node server.mjs), not when imported by tests.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const port = Number(process.env.X_ZOHO_CATALYST_LISTEN_PORT || process.env.PORT || 9000);
  createServer().listen(port, () => console.log(`Listening on port ${port}`));
}
