// Copies the static pages into dist/ so static hosts (e.g. Zoho Catalyst Slate)
// have an output directory to publish.
import { cpSync, mkdirSync, rmSync, existsSync } from "node:fs";

const files = ["index.html", "privacy.html", "terms.html", "data-deletion.html"];

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });

for (const f of files) {
  if (existsSync(f)) cpSync(f, `dist/${f}`);
}

console.log(`Copied ${files.filter((f) => existsSync(f)).length} files to dist/`);
