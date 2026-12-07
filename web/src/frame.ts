import "./styles/index.css";
import { sectionByKey } from "./sections";
import { initProximity } from "./motion/proximity";

/**
 * /frame.html?section=<key>&state=<state> -> one section at 1440 x its design height (SectionDef.heights), settled:
 * no motion, no pin, no forge canvas (the section ground is solid, as in the Pen exports). See web/README.md.
 */
async function main() {
  const root = document.documentElement;
  const q = new URLSearchParams(location.search);
  const key = q.get("section") ?? "";
  const def = sectionByKey(key);
  if (!def) throw new Error(`unknown section "${key}"`);
  const state = q.get("state") ?? def.defaultState;
  if (!def.states.includes(state)) throw new Error(`section "${key}" has no state "${state}" (has: ${def.states.join(", ")})`);
  root.dataset.settled = "1";
  const frame = document.getElementById("frame")!;
  frame.style.height = `${def.heights[state] ?? 0}px`;
  def.mount(frame, { state, settled: true });
  initProximity(frame, { settled: true });
  await document.fonts.ready;
  // fonts requested by the freshly mounted DOM start loading after layout: let them queue, then wait again
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  await document.fonts.ready;
  root.dataset.ready = "1";
}

main().catch((err) => {
  console.error(err);
  document.documentElement.dataset.error = String(err?.message ?? err);
  document.documentElement.dataset.ready = "error";
});
