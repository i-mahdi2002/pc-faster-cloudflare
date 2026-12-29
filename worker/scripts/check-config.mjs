// Guards against deploying a half-configured or Production target.
// Usage: node scripts/check-config.mjs [--preview]
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = ["wrangler.api.toml", "wrangler.storefront.toml"];
const problems = [];

for (const file of files) {
  const text = readFileSync(join(root, file), "utf8");
  if (/production/i.test(text.split("[env.preview]")[0] || "") && /d1_databases|services/.test(text.split("[env.preview]")[0] || "")) {
    problems.push(`${file}: top-level section must not declare bindings`);
  }
  if (process.argv.includes("--preview") && text.includes("REPLACE_WITH_")) {
    problems.push(`${file}: placeholder value still present (set the Preview D1 database_id)`);
  }
  if (/pc-faster-store-(?!preview)[a-z-]*\b/.test(text.replace(/pc-faster-store-api-unconfigured/g, ""))) {
    problems.push(`${file}: a non-preview production worker name was found`);
  }
}

if (problems.length) {
  console.error("Config check failed:\n- " + problems.join("\n- "));
  process.exit(1);
}
console.log("Config check passed" + (process.argv.includes("--preview") ? " (preview)" : "") + ".");
