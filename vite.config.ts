import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { cpSync, createReadStream, existsSync, writeFileSync } from "node:fs";
import { resolve, normalize, sep } from "node:path";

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
      server.middlewares.use("/derived", (req, res, next) => {
        const rel = normalize(decodeURIComponent((req.url ?? "/").split("?")[0])).replace(/^([/\\])+/, "");
        const file = resolve(OUT, rel);
        const type = TYPES[file.slice(file.lastIndexOf("."))];
        if (!file.startsWith(OUT + sep) || !type || !existsSync(file)) return next();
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
      .replace("</head>", `    <meta name="robots" content="noindex, nofollow" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP.replace(/; frame-ancestors 'none'/, "")}" />\n  </head>`)
      .replace('content="/derived/og.png"', `content="${SITE}/derived/og.png"`)
      .replace("</title>", SITE ? `</title>\n    <meta property="og:url" content="${SITE}/" />` : "</title>"),
    closeBundle() {
      if (!existsSync(resolve(OUT, "index.json"))) throw new Error(`no demo data at ${OUT}: run npm run demo:data first`);
      cpSync(OUT, resolve(outDir, "derived"), { recursive: true });
      writeFileSync(resolve(outDir, "_headers"), HEADERS);
      writeFileSync(resolve(outDir, "vercel.json"), JSON.stringify(VERCEL, null, 2) + "\n");
    },
  };
}

export default defineConfig({
  plugins: [react(), derived(), ...(DEMO ? [demo()] : [])],
  server: { port: 5199, strictPort: true },
  build: DEMO ? { outDir: "dist-demo", emptyOutDir: true } : {},
  preview: { port: 5198, strictPort: true },
});
