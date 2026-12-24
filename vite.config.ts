import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { createReadStream, existsSync } from "node:fs";
import { resolve, normalize, sep } from "node:path";

// Drill and map files are derived from licensed GRID data, so they live
// outside the repo (PRESNAP_OUT_DIR, default ../presnap-derived) and are
// served from there in development. They are never copied into public/.
const OUT = resolve(process.env.PRESNAP_OUT_DIR ?? resolve(import.meta.dirname, "../presnap-derived"), "derived");

function derived(): Plugin {
  return {
    name: "presnap-derived",
    configureServer(server) {
      server.middlewares.use("/derived", (req, res, next) => {
        const rel = normalize(decodeURIComponent((req.url ?? "/").split("?")[0])).replace(/^([/\\])+/, "");
        const file = resolve(OUT, rel);
        if (!file.startsWith(OUT + sep) || !file.endsWith(".json") || !existsSync(file)) return next();
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");
        createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), derived()],
  server: { port: 5199, strictPort: true },
});
