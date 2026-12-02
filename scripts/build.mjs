// Build for Cloudflare Pages: copies the site into dist/ and writes dist/env.js from the Pages environment variables.
// No dependencies. Run locally with: node scripts/build.mjs
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

// 1. Static files: pages, styles, script, images, fonts, headers, robots. Nothing else is published.
for (const f of readdirSync(root)) {
  if (/\.html$/.test(f) || ["styles.css", "app.js", "_headers", "robots.txt", "favicon.png", "apple-touch-icon.png"].includes(f)) cpSync(join(root, f), join(dist, f));
}
for (const d of ["img", "fonts"]) if (existsSync(join(root, d))) cpSync(join(root, d), join(dist, d), { recursive: true });

// 2. env.js: defaults from the repository file, overridden by the Pages environment variables
const KEYS = ["META_PIXEL_ID", "GTM_ID", "GOOGLE_TAG_ID", "WEBHOOK_URL", "WHATSAPP", "NOTIFY_URL"];
const sandbox = { window: {} };
vm.runInNewContext(readFileSync(join(root, "env.js"), "utf8"), sandbox);
const env = { ...sandbox.window.CX_ENV };
for (const k of KEYS) if (process.env[k] !== undefined) env[k] = process.env[k].trim();
const out = {};
for (const k of KEYS) out[k] = env[k] ?? "";
writeFileSync(
  join(dist, "env.js"),
  `/* Generated at build time from the Cloudflare Pages environment variables. Do not edit: change the variables and redeploy. */\nwindow.CX_ENV = ${JSON.stringify(out, null, 2)};\n`,
);

// 3. Public address of the site (canonical link), if provided
const site = (process.env.SITE_URL || "").trim().replace(/\/+$/, "");
if (site) {
  for (const f of readdirSync(dist).filter((n) => n.endsWith(".html"))) {
    const p = join(dist, f);
    writeFileSync(p, readFileSync(p, "utf8").replaceAll("https://clientx.ai/plan2027/", site + "/"));
  }
}

// 4. Summary + sanity checks (warnings only: they never block a deployment)
const on = (v) => (v ? "ON " : "off");
console.log("\nClientX Plan 2027 : build summary");
console.log(`  Meta pixel        ${on(out.META_PIXEL_ID)} ${out.META_PIXEL_ID}`);
console.log(`  Google Tag Manager ${on(out.GTM_ID)} ${out.GTM_ID}`);
console.log(`  Google tag        ${on(out.GOOGLE_TAG_ID)} ${out.GOOGLE_TAG_ID}`);
console.log(`  WhatsApp          ${on(out.WHATSAPP)} ${out.WHATSAPP}`);
console.log(`  Site URL          ${site || "(not set, canonical link keeps its default)"}`);
const warn = (m) => console.warn("  WARNING: " + m);
if (out.GTM_ID && !/^GTM-[A-Z0-9]+$/.test(out.GTM_ID)) warn("GTM_ID should look like GTM-XXXXXXX");
if (out.META_PIXEL_ID && !/^\d{6,}(,\d{6,})*$/.test(out.META_PIXEL_ID)) warn("META_PIXEL_ID should be digits only (several: 111,222)");
if (out.GOOGLE_TAG_ID && !/^(G|AW)-[A-Z0-9]+$/.test(out.GOOGLE_TAG_ID)) warn("GOOGLE_TAG_ID should look like G-XXXXXXXXXX or AW-XXXXXXXXX");
if (out.GTM_ID && out.META_PIXEL_ID) warn("GTM_ID and META_PIXEL_ID are both set: if Meta also runs inside GTM, events are counted twice.");
console.log("");
