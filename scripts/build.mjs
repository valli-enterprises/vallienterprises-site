// Copies everything in app/ (the static pages) into dist/ so static hosts
// (e.g. Zoho Catalyst Slate) have an output directory to publish.
//
// Pages use root-relative links (/privacy.html), so app/ is copied to the dist root.
// It is ALSO copied to dist/app/ so that /app/ and /app/index.html work too.
// Each copy of index.html labels itself so you can tell which one is being served.
import { cpSync, mkdirSync, rmSync, existsSync, readFileSync, writeFileSync } from "node:fs";

if (!existsSync("app")) {
  console.error("app/ directory not found");
  process.exit(1);
}

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });
cpSync("app", "dist", { recursive: true });
cpSync("app", "dist/app", { recursive: true });

function label(file, where) {
  if (!existsSync(file)) return;
  const html = readFileSync(file, "utf8").replaceAll("__SERVED_FROM__", where);
  writeFileSync(file, html);
}

label("dist/index.html", "root folder (dist/index.html)");
label("dist/app/index.html", "app folder (dist/app/index.html)");

console.log("Copied app/ to dist/ and dist/app/");
