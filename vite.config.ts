import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { cpSync, createReadStream, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, normalize, sep } from "node:path";
import { FIRST_FONTS, bootPlan, bootScript } from "./src/boot.ts";

// Drill and map files are derived from licensed GRID data, so they live
// outside the repo (PRESNAP_OUT_DIR, default ../presnap-derived) and are
// served from there in development. They are never copied into public/.
// The online demo (VITE_DEMO=1, npm run build:demo) uses the small folder pipeline/demo.py writes, and
// a build of it carries that folder at /derived: a plain static site, no server code.
const DEMO = process.env.VITE_DEMO === "1";
const BASE = resolve(process.env.PRESNAP_OUT_DIR ?? resolve(import.meta.dirname, "../presnap-derived"));
const OUT = resolve(BASE, DEMO ? "demo" : "derived");

// the map pictures (pipeline/floor.mjs) as well as the data
const TYPES: Record<string, string> = { ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png" };

function derived(): Plugin {
  return {
    name: "presnap-derived",
    configureServer(server) {
      server.middlewares.use("/derived", (req, res) => {
        const rel = normalize(decodeURIComponent((req.url ?? "/").split("?")[0])).replace(/^([/\\])+/, "");
        const file = resolve(OUT, rel);
        const type = TYPES[file.slice(file.lastIndexOf("."))];
        // a missing file is a 404, not the app's page: without the match data, the app then says so plainly
        if (!file.startsWith(OUT + sep) || !type || !existsSync(file)) { res.statusCode = 404; res.end(); return; }
        res.setHeader("Content-Type", type);
        // the map pictures are large and change only when the pipeline runs: let the browser keep them for a while
        res.setHeader("Cache-Control", type === "application/json" ? "no-store" : "max-age=600");
        createReadStream(file).pipe(res);
      });
    },
  };
}

// Only our own files: no outside requests, ever. Inline styles are React's style attributes; data: fonts are the small ones Vite inlines into the CSS.
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; "
  + "connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";
// Hashed files forever, the data briefly; not indexed until we submit. The same rules for both kinds of host:
// _headers (Netlify, Cloudflare Pages) and vercel.json (Vercel, which doesn't read _headers).
const RULES: [string, string, [string, string][]][] = [
  ["/assets/*", "/assets/(.*)", [["Cache-Control", "public, max-age=31536000, immutable"]]],
  ["/derived/*", "/derived/(.*)", [["Cache-Control", "public, max-age=600"]]],
  ["/*", "/(.*)", [["X-Robots-Tag", "noindex"], ["Referrer-Policy", "no-referrer"], ["X-Content-Type-Options", "nosniff"], ["Content-Security-Policy", CSP]]],
];
const HEADERS = RULES.map(([path, , hs]) => `${path}\n${hs.map(([k, v]) => `  ${k}: ${v}`).join("\n")}\n`).join("");
const VERCEL = { headers: RULES.map(([, source, hs]) => ({ source, headers: hs.map(([key, value]) => ({ key, value })) })) };
// shared links need the picture's full address: VITE_SITE_URL, required when building to publish (npm run build:publish)
const SITE = (process.env.VITE_SITE_URL ?? "").replace(/\/+$/, "");
const PUBLISH = process.env.PRESNAP_PUBLISH === "1";

const BOOT = "/__presnap_boot__.js";

function demo(): Plugin {
  let outDir = "dist-demo";
  return {
    name: "presnap-demo",
    apply: "build",
    configResolved(c) {
      outDir = c.build.outDir;
      if (PUBLISH && !/^https:\/\//.test(SITE)) throw new Error("build:publish needs VITE_SITE_URL, the site's full https address, for the picture shared links show");
    },
    // not indexed until we submit; our own files only; the share picture's full address when the site is known
    transformIndexHtml: (html) => html
      // the boot script (src/boot.ts) after the policy, so the policy covers it; closeBundle fills in its name
      .replace("</head>", `    <meta name="robots" content="noindex, nofollow" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP.replace(/; frame-ancestors 'none'/, "")}" />\n    <script src="${BOOT}"></script>\n  </head>`)
      .replace('content="/derived/og.png"', `content="${SITE}/derived/og.png"`)
      .replace("</title>", SITE ? `</title>\n    <meta property="og:url" content="${SITE}/" />` : "</title>"),
    closeBundle() {
      if (!existsSync(resolve(OUT, "index.json"))) throw new Error(`no demo data at ${OUT}: run npm run demo:data first`);
      cpSync(OUT, resolve(outDir, "derived"), { recursive: true });
      // the first screen's files, started before the app runs: names from the demo index
      const plan = bootPlan(JSON.parse(readFileSync(resolve(OUT, "index.json"), "utf8")));
      const src = bootScript(plan);
      const name = `/assets/boot-${createHash("sha256").update(src).digest("base64url").slice(0, 8)}.js`;
      writeFileSync(resolve(outDir, name.slice(1)), src);
      const page = resolve(outDir, "index.html");
      const html = readFileSync(page, "utf8");
      if (!html.includes(BOOT)) throw new Error("boot: index.html has no boot script tag");
      writeFileSync(page, html.replace(BOOT, name));
      writeFileSync(resolve(outDir, "_headers"), HEADERS);
      writeFileSync(resolve(outDir, "vercel.json"), JSON.stringify(VERCEL, null, 2) + "\n");
    },
  };
}

export default defineConfig({
  plugins: [react(), derived(), ...(DEMO ? [demo()] : [])],
  // the address the README and Round desk give: one host, so it works where localhost means IPv6
  server: { host: "127.0.0.1", port: 5199, strictPort: true },
  // the demo carries the first screen's four font files inside its CSS, so a far visitor waits no extra round trip for them
  build: DEMO ? { outDir: "dist-demo", emptyOutDir: true, assetsInlineLimit: (file) => (FIRST_FONTS.test(file) ? true : undefined) } : {},
  preview: { port: 5198, strictPort: true },
});
