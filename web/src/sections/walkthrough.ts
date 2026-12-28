import "../styles/sections/walkthrough.css";
import { Rail, type SelectHow } from "../components/rail";
import { h } from "../dom";
import { buildBeat, type BeatParts } from "./walkthrough/beat";
import { copy } from "./walkthrough/copy";
import { mountNarrow } from "./walkthrough/narrow";
import { BEATS, runStage } from "./walkthrough/stage";
import type { SectionDef } from "./types";

/**
 * walkthrough (Pen tX9eP measure, gCiLa assay, F5hJj refine): one change, three steps. The label, the h2 and the rail
 * in the text column, then the beat's h3, command, sentence and reviewer line (assay adds the GitClear source); the
 * captured output bottom-aligned in the free column, with its caption. The metal rests top right of the free column
 * through all three beats (liquid at measure, the block forms at assay, shines at refine). Copy: ./walkthrough/copy.ts.
 *
 * Renders:
 * - frame (frame.html, state measure / assay / refine): that beat exactly.
 * - live wide page: one pinned stage, three snap points in its hold (./walkthrough/stage.ts); the output swaps in place.
 * - settled wide page (?settled=1 / reduced motion): the three beats stacked, one 900 px stage each, the rail an index.
 * - narrow page (./walkthrough/narrow.ts): the three beats stacked, the rail an index.
 */
const STATES = ["measure", "assay", "refine"] as const;
const heights = { measure: 900, assay: 900, refine: 900 } as const;
const KEY = "walkthrough";

/** the label, the h2 and the rail; live, all three are main items (they arrive while the stage enters) */
function head(rail: HTMLElement, reveal: boolean): HTMLElement[] {
  const main = (i: number) => (reveal ? { "data-i": String(i), "data-main": "" } : {});
  if (reveal) Object.assign(rail.dataset, { i: "2", main: "" });
  return [h("p", { class: "t-label t-label--molten", ...main(0) }, copy.label), h("h2", { class: "t-h2", ...main(1) }, copy.title), rail];
}

/** one stage: the text column (head + beat texts stacked in one cell) and the free column (outputs stacked) */
function stage(rail: HTMLElement, beats: BeatParts[], reveal: boolean): HTMLElement {
  const text = h("div", { class: "col-text wt__col", "data-reveal": reveal ? "" : undefined }, ...head(rail, reveal), h("div", { class: "wt__texts" }, ...beats.map((b) => b.text)));
  const free = h("div", { class: "col-free" }, h("div", { class: "col-free__forge" }), h("div", { class: "wt__outs" }, ...beats.map((b) => b.out)));
  return h("div", { class: "grid" }, text, free);
}

export const walkthrough: SectionDef = {
  key: KEY,
  states: STATES,
  defaultState: "measure",
  heights,
  // the hold: three beats x 80 % of the viewport height of scroll; one snap point at the centre of each
  hold: { length: (v) => BEATS * 0.8 * v.vh, snap: [1 / 6, 3 / 6, 5 / 6] },
  mount(root, opts) {
    const state = opts.state ?? this.defaultState;
    const onPage = root.matches(".slot__box");
    const el = h("section", { class: "sec sec-walkthrough", "data-section": KEY, "aria-label": copy.title });
    root.replaceChildren(el);
    const railSteps = copy.beats.map((b) => ({ label: b.rail }));

    if (opts.narrow) return mountNarrow(el, !opts.settled);

    if (opts.settled && !onPage) {
      // frame.html: one keyframe
      const k = STATES.indexOf(state as (typeof STATES)[number]) + 1;
      el.dataset.mode = "frame";
      el.dataset.state = state;
      el.dataset.active = String(k);
      const rail = Rail({ steps: railSteps, active: k, label: copy.railLabel, role: "nav" });
      el.append(stage(rail.el, [buildBeat(copy.beats[k - 1]!, k)], false));
      return;
    }

    if (opts.settled) {
      // reduced motion / ?settled=1: the three beats stacked, one stage each, the rail an index
      el.dataset.mode = "stacked";
      copy.beats.forEach((b, i) => {
        const k = i + 1;
        const rail = Rail({
          steps: railSteps,
          active: k,
          label: copy.railLabel,
          role: "nav",
          onSelect: (to) => el.querySelector<HTMLElement>(`[data-stack="${to}"]`)?.scrollIntoView({ block: "start" }),
        });
        el.append(h("div", { class: "wt__frame", "data-stack": k }, stage(rail.el, [buildBeat(b, k)], false)));
      });
      return;
    }

    // live wide page: the stage
    el.dataset.mode = "live";
    let select = (_k: number, _how: SelectHow) => {};
    const rail = Rail({ steps: railSteps, active: 1, label: copy.railLabel, id: KEY, onSelect: (k, how) => select(k, how) });
    const beats = copy.beats.map((b, i) => buildBeat(b, i + 1, { panel: `${KEY}-panel-${i + 1}`, tab: `${KEY}-tab-${i + 1}` }));
    el.append(stage(rail.el, beats, true));
    const run = runStage({ key: KEY, section: el, rail, beats });
    select = run.select;
    return run.dispose;
  },
};
