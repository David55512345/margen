// Manual browser regression: node node_modules/vite/bin/vite.js --config tests/reader-scroll.vite.mjs
import { defineConfig } from "vite";
export default defineConfig({ cacheDir: "node_modules/.vite-scroll-test", server: { host: "127.0.0.1", port: 5173 } });
