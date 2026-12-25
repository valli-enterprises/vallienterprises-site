// Copies everything in app/ (the static pages) into dist/ so static hosts
// (e.g. Zoho Catalyst Slate) have an output directory to publish.
// Pages use root-relative links (/privacy.html), so app/ contents go to the dist root.
import { cpSync, mkdirSync, rmSync, existsSync } from "node:fs";

if (!existsSync("app")) {
  console.error("app/ directory not found");
  process.exit(1);
}

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });
cpSync("app", "dist", { recursive: true });

console.log("Copied app/ to dist/");
