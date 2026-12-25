// Copies everything in app/ (the static pages) into dist/ so static hosts
// (e.g. Zoho Catalyst Slate) have an output directory to publish.
//
// Pages use root-relative links (/privacy.html), so app/ is copied to the dist root.
// It is ALSO copied to dist/app/ so that /app/ and /app/index.html work too
// (the custom domain has been seen redirecting to /app/).
import { cpSync, mkdirSync, rmSync, existsSync } from "node:fs";

if (!existsSync("app")) {
  console.error("app/ directory not found");
  process.exit(1);
}

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });
cpSync("app", "dist", { recursive: true });
cpSync("app", "dist/app", { recursive: true });

console.log("Copied app/ to dist/ and dist/app/");
