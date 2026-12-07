import "./styles/index.css";
import "./styles/page.css";
import { sections } from "./sections";
import { initProximity } from "./motion/proximity";
import { initReveal } from "./motion/reveal";
import { isSettled } from "./motion/settled";
import { anchorOf, createSlot, initPage } from "./page/shell";
import { initForge } from "./page/forge";
import { initGlide, restorePosition } from "./page/glide";
import { isNarrow, onModeChange } from "./page/mode";
import { timeline } from "./page/timeline";
import { initTrack } from "./page/track";
import { initProgress } from "./page/progress";
import { trackY } from "./page/tracks";

/**
 * Full page. Live (motion allowed + WebGL, or `?forge=0`): the two tracks (src/page/tracks.ts): every section a
 * pinned full-viewport stage over its runway, the reveal driven by its P, the glide across content phases, the forge
 * moving between states. `?settled=1`, prefers-reduced-motion or no WebGL: every section in flow in its final state,
 * no pin, no glide, no canvas. `data-ready` follows frame.html's contract.
 *
 * Narrow (src/page/mode.ts, below 1024 px): `html[data-narrow]`, the sections in flow at the viewport width. Live:
 * the reveal driven by each item's own place in the viewport, the progress bar and the forge's light mobile mode; no
 * stage, no glide. Settled: the same layout in its final state. Crossing the breakpoint rebuilds the page in place
 * (no reload) and keeps the reader at the same section.
 */
type Off = () => void;
const html = document.documentElement;
const params = new URLSearchParams(location.search);
const settledByUrl = params.get("settled") === "1";
const forgeOff = params.get("forge") === "0";
/** no WebGL: the page runs settled from then on (exactly the frames) */
let noWebGL = false;

function boot(narrow: boolean): Off {
  const offs: (Off | void)[] = [];
  if (settledByUrl || noWebGL) html.dataset.settled = "1";
  else delete html.dataset.settled;
  if (narrow) html.dataset.narrow = "";
  else delete html.dataset.narrow;
  // the forge first: without WebGL the page runs settled
  const forge = !isSettled() && !forgeOff ? initForge({ narrow }) : null;
  if (!isSettled() && !forgeOff && !forge) {
    noWebGL = true;
    html.dataset.settled = "1";
  }
  if (forge) offs.push(forge.dispose);
  const live = !isSettled();
  const tracks = live && !narrow;
  const page = document.getElementById("page")!;
  const slots = sections.map((def) => {
    const s = createSlot(def, tracks);
    page.append(s.slot);
    offs.push(def.mount(s.box, { state: def.defaultState, settled: !live, narrow }));
    return s;
  });
  offs.push(initPage(slots, tracks ? "tracks" : narrow ? "narrow" : "flow"));
  offs.push(initProximity(page));
  if (tracks) {
    offs.push(initGlide(), initTrack(), initProgress(), initReveal(page), restorePosition());
  } else if (live) {
    offs.push(initProgress(), initReveal(page, { view: true }));
  }
  return () => {
    for (const off of offs.reverse()) off?.();
    page.replaceChildren();
    delete html.dataset.narrow;
  };
}

/** the section at the top of the viewport and how far into it (0..1 of its span) */
function where(): { key: string; f: number } | null {
  const y = window.scrollY;
  if ("tracks" in html.dataset) {
    const a = anchorOf(y);
    return a ? { key: a.key, f: 0 } : null;
  }
  let at: { key: string; f: number } | null = null;
  for (const s of timeline.spans) if (y >= s.top - 1) at = { key: s.key, f: Math.min(1, (y - s.top) / Math.max(1, s.bottom - s.top)) };
  return at;
}

function goTo(at: { key: string; f: number }): void {
  const s = timeline.span(at.key);
  if (!s) return;
  const y = "tracks" in html.dataset ? (s.index === 0 ? 0 : trackY(s.stops, 0.7)) : s.top + at.f * (s.bottom - s.top);
  window.scrollTo({ top: Math.max(0, Math.round(y)), behavior: "instant" });
}

async function main() {
  let narrow = isNarrow();
  let off = boot(narrow);
  // where the reader is, kept while the layout matches the window: the resize that crosses the breakpoint re-lays the
  // old mode out at the new width (and may move the scroll) before the mode change arrives
  let last: ReturnType<typeof where> = null;
  window.addEventListener("scroll", () => {
    if (isNarrow() === narrow) last = where();
  }, { passive: true });
  onModeChange((next) => {
    if (next === narrow) return;
    const at = last ?? where();
    off();
    narrow = next;
    off = boot(narrow);
    if (!at) return;
    goTo(at);
    // once more after the new layout has settled (a late re-measure or the browser's scroll anchoring may move it)
    requestAnimationFrame(() => requestAnimationFrame(() => goTo(at)));
  });
  await document.fonts.ready;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  html.dataset.ready = "1";
}

main().catch((err) => {
  console.error(err);
  document.documentElement.dataset.error = String((err as Error)?.message ?? err);
  document.documentElement.dataset.ready = "error";
});
