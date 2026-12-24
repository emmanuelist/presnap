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

// Static hosts that read a _headers file (Netlify, Cloudflare Pages): hashed files forever, the data briefly.
const HEADERS = `/assets/*
  Cache-Control: public, max-age=31536000, immutable
/derived/*
  Cache-Control: public, max-age=600
/*
  X-Robots-Tag: noindex
  Referrer-Policy: no-referrer
`;

function demo(): Plugin {
  let outDir = "dist-demo";
  return {
    name: "presnap-demo",
    apply: "build",
    configResolved(c) { outDir = c.build.outDir; },
    // not indexed until we submit
    transformIndexHtml: (html) => html.replace("</head>", `    <meta name="robots" content="noindex, nofollow" />\n  </head>`),
    closeBundle() {
      if (!existsSync(resolve(OUT, "index.json"))) throw new Error(`no demo data at ${OUT}: run npm run demo:data first`);
      cpSync(OUT, resolve(outDir, "derived"), { recursive: true });
      writeFileSync(resolve(outDir, "_headers"), HEADERS);
    },
  };
}

export default defineConfig({
  plugins: [react(), derived(), ...(DEMO ? [demo()] : [])],
  server: { port: 5199, strictPort: true },
  build: DEMO ? { outDir: "dist-demo", emptyOutDir: true } : {},
  preview: { port: 5198, strictPort: true },
});
