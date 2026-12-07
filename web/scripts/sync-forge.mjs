// Copies the forge's two owner files into web/src/gl so there is ONE source for each:
//   designs/shaders/molten-metal.glsl  -> web/src/gl/molten-metal.glsl
//   designs/exports/v4/poses.json      -> web/src/gl/poses.json
// Run by the Vite plugin in vite.config.ts on every dev start / build (and on change while the dev server runs),
// or by hand: `npm run sync:forge`. Never edit the copies: edit the sources.
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(web, "..");

export const FORGE_SOURCES = [
  [resolve(repo, "designs/shaders/molten-metal.glsl"), resolve(web, "src/gl/molten-metal.glsl")],
  [resolve(repo, "designs/exports/v4/poses.json"), resolve(web, "src/gl/poses.json")],
];

/** Copy each source whose content differs from its copy; returns the copies written. */
export function syncForge() {
  const written = [];
  for (const [from, to] of FORGE_SOURCES) {
    if (!existsSync(from)) throw new Error(`sync-forge: missing source ${from}`);
    if (existsSync(to) && readFileSync(to).equals(readFileSync(from))) continue;
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    written.push(to);
  }
  return written;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const w = syncForge();
  console.log(w.length ? `sync-forge: wrote ${w.join(", ")}` : "sync-forge: up to date");
}
