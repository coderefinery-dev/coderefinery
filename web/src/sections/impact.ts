import "../styles/sections/impact.css";
import { h } from "../dom";
import { Beam, setBeam } from "../motion/beam";
import { isSettled } from "../motion/settled";
import { speedCounter } from "../motion/speed-counter";
import { StageList } from "../components/stage-list";
import { onFrame } from "../page/loop";
import { timeline } from "../page/timeline";
import { onTrack } from "../page/track";
import { copy } from "./impact/copy";
import { footprints } from "./impact/footprints";
import { activeStage, COLS, FIELD_X, FIELD_Y, fromTrack, fromView, LIT, PITCH, settledModel, TESTS, type Model } from "./impact/model";
import type { SectionDef } from "./types";

/**
 * impact: run only what a change touches. Pen node O0jJT (final); k1 / k2 are the scrub's earlier states (no Pen frame).
 * Live (src/page/tracks.ts): title, lede, the StageList, the chip and the caption reveal in the content phase and the field floods in after
 * them (k1 is complete at 0.7); the hold (see `hold`) scrubs k1 -> k2 -> final: the change chip, the footprint
 * lines, the dimmed field, the five-repo shares, the floor beam and the StageList's active row (1 during k1, 2 during
 * k2, 3 at final, where 2.75 s counts). Settled: the state's model, no motion.
 *
 * Narrow page: one column in reading order (title, lede, StageList, chip, the figure, caption, shares, floor). The
 * figure is the design's field and footprints at their own coordinates (FIG, a window of the 1440 x 900 stage) scaled
 * to the column width. Live, the story is driven by the figure's own way through the viewport instead of the hold:
 * t 0 when its top reaches VIEW_FROM of the viewport, 1 when its middle reaches VIEW_TO (fromView in impact/model.ts:
 * the field floods in, then k2, then final). Reversible, like the scrub.
 */
const heights = { k1: 900, k2: 900, final: 900 } as const;

/** the stage's faint verticals, every 48 px (wide page only) */
function rules(): HTMLElement {
  const el = h("div", { class: "imp-rules", "aria-hidden": "true" });
  for (let x = 0; x < 1440; x += 48) el.append(h("i", { style: `left:${x}px` }));
  return el;
}
/** the figure's window of the stage, design px: the field, the footprints from under the chip, the lit glows */
export const FIG = { x: 700, y: 148, w: 572, h: 470 } as const;
/** narrow: the figure's top at this share of the viewport starts the story, its middle at VIEW_TO ends it */
export const VIEW_FROM = 0.9;
export const VIEW_TO = 0.3;

export const impact: SectionDef = {
  key: "impact",
  states: ["k1", "k2", "final"],
  defaultState: "final",
  heights,
  // the scrub k1 -> k2 -> final runs across a hold of three steps of 80 % of the viewport
  hold: { length: (v) => 3 * 0.8 * v.vh },
  mount(root, opts) {
    const state = opts.state ?? this.defaultState;
    const live = !isSettled(opts.settled);
    const narrow = !!opts.narrow;


    const cells: HTMLElement[] = [];
    const field = h("div", { class: "imp-field", "aria-hidden": "true" });
    for (let i = 0; i < TESTS; i++) {
      const c = h("i", { class: "imp-cell", style: `left:${FIELD_X + (i % COLS) * PITCH}px;top:${FIELD_Y + Math.floor(i / COLS) * PITCH}px` });
      if (LIT.includes(i)) c.dataset.lit = "1";
      cells.push(c);
      field.append(c);
    }

    const foot = footprints();
    const stages = StageList(copy.stages, { result: copy.result, source: copy.source });
    const title = h("h2", { class: "imp-title", "data-i": "0" }, copy.title);
    const lede = h("div", { class: "imp-lede", "data-i": "1" }, copy.lede);
    stages.el.dataset.i = "2";
    const chip = h("div", { class: "imp-chip", "data-i": "3" }, h("div", { class: "imp-chip__file" }, copy.chipFile), h("div", { class: "imp-chip__what" }, copy.chipWhat));
    const caption = h("div", { class: "imp-caption", "data-i": "4" }, copy.caption.all);

    const bars = h("div", { class: "imp-bars" }, h("div", { class: "imp-bars__head" }, copy.sharesHead));
    const fills: HTMLElement[] = [];
    const vals: HTMLElement[] = [];
    copy.shares.forEach((s, i) => {
      if (narrow) {
        // one row per repo: name, the track with its fill (a share of the track), the value
        const fill = h("i", { class: "imp-bar__fill" });
        const val = h("div", { class: "imp-bar__val" }, s.label);
        fills.push(fill);
        vals.push(val);
        bars.append(h("div", { class: "imp-bar" }, h("div", { class: "imp-bar__repo" }, s.repo), h("i", { class: "imp-bar__track" }, fill), val));
        return;
      }
      const y = 716 + i * 20;
      const fill = h("i", { class: "imp-bar__fill", style: `top:${y + 3}px` });
      const val = h("div", { class: "imp-bar__val", style: `top:${y}px` }, s.label);
      fills.push(fill);
      vals.push(val);
      bars.append(h("div", { class: "imp-bar__repo", style: `top:${y}px` }, s.repo), h("i", { class: "imp-bar__track", style: `top:${y + 3}px` }), fill, val);
    });
    const floor = Beam({ thickness: 2, className: "imp-floor" });

    // narrow: the field and the footprints at their stage coordinates, inside a window scaled to the column
    const world = narrow ? h("div", { class: "imp-fig__world" }, field, ...foot.svgs) : null;
    const fig = world ? h("div", { class: "imp-fig", "aria-hidden": "true", "data-clip": "" }, world) : null;
    // reveal: title (main), lede, the stage list, the change chip, the caption in the first 60 % of the content
    // phase; the field floods in after them (narrow: each item as it comes into view)
    const stage = fig
      ? h("div", { class: "imp-stage", ...(live ? { "data-reveal": "" } : {}) }, title, lede, stages.el, chip, fig, caption, bars, floor)
      : h("div", { class: "imp-stage", ...(live ? { "data-reveal": "", "data-span": "0,0.6" } : {}) }, rules(), title, lede, stages.el, chip, field, ...foot.svgs, caption, bars, floor);
    const el = h("section", { class: "sec sec-impact", "data-section": "impact", "data-state": state }, stage);
    root.replaceChildren(el);

    let counting = false;
    let landed = false;
    const render = (m: Model) => {
      stage.dataset.dim = m.dim ? "1" : "0";
      stage.dataset.fin = m.fin ? "1" : "0";
      stage.dataset.chip = m.chip ? "1" : "0";
      const shown = Math.round(m.flood * TESTS);
      cells.forEach((c, i) => (c.style.opacity = i < shown ? "" : "0"));
      foot.render(m.draw, m.fin);
      caption.textContent = m.fin ? copy.caption.done : m.chip ? copy.caption.matching : copy.caption.all;
      // narrow: the same share of a fluid track (the design's track is 560 px)
      fills.forEach((f, i) => (f.style.width = narrow ? `${((copy.shares[i]!.px / 560) * 100 * m.shares).toFixed(3)}%` : `${copy.shares[i]!.px * m.shares}px`));
      vals.forEach((v) => (v.style.opacity = String(Math.min(1, m.shares * 2))));
      bars.style.opacity = m.shares > 0 ? "1" : "0";
      setBeam(floor, m.floor);
      stages.setActive(activeStage(m));
      stages.showResult(m.fin);
      if (m.fin && !landed && !counting) {
        counting = true;
        void speedCounter(stages.time(2), { onLand: () => (landed = true) })
          .play()
          .then(() => (counting = false));
      } else if (!m.fin) landed = false;
    };

    // narrow: the figure's scale follows the column width
    const ro = fig && world ? new ResizeObserver(() => world.style.setProperty("--fig-k", String(fig.clientWidth / FIG.w))) : null;
    if (ro && fig) ro.observe(fig);

    if (!live) {
      render(settledModel(state));
      stage.dataset.rest = "1";
      return ro ? () => ro.disconnect() : undefined;
    }
    if (fig && ro) {
      // the figure's own way through the viewport drives the story (measured on layout only)
      let top = 0;
      let height = 1;
      const measure = () => {
        const r = fig.getBoundingClientRect();
        top = r.top + window.scrollY;
        height = r.height;
      };
      measure();
      const offLayout = timeline.onLayout(measure);
      let last = Number.NaN;
      render(fromView(0));
      const offFrame = onFrame((f) => {
        const from = top - VIEW_FROM * f.fit.vh;
        const to = top + height / 2 - VIEW_TO * f.fit.vh;
        const t = Math.min(1, Math.max(0, (f.y - from) / Math.max(1, to - from)));
        if (t !== last) {
          last = t;
          render(fromView(t));
        }
        return false;
      });
      return () => {
        ro.disconnect();
        offLayout();
        offFrame();
      };
    }
    render(fromTrack(0));
    return onTrack("impact", (p) => render(fromTrack(p)));
  },
};
