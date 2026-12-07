import { defineConfig, type Plugin } from "vite";
import { resolve } from "node:path";
// @ts-expect-error plain .mjs script, no types
import { FORGE_SOURCES, syncForge } from "./scripts/sync-forge.mjs";

/** Keeps web/src/gl/{molten-metal.glsl, poses.json} identical to their sources in designs/ (scripts/sync-forge.mjs). */
function syncForgePlugin(): Plugin {
  return {
    name: "sync-forge",
    buildStart() {
      syncForge();
    },
    configureServer(server) {
      const sources = (FORGE_SOURCES as [string, string][]).map(([from]) => from);
      server.watcher.add(sources);
      server.watcher.on("change", (file) => {
        if (sources.includes(file)) syncForge();
      });
    },
  };
}

export default defineConfig({
  plugins: [syncForgePlugin()],
  server: { port: 5180, strictPort: true },
  // frame.html (one section per frame, for the visual tests) is served by the dev server only; the build ships index.html
  build: { rollupOptions: { input: { main: resolve(__dirname, "index.html") } } },
});
