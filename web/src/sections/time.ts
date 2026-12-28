import "../styles/sections/time.css";
import { Figure } from "../components/figure";
import { h } from "../dom";
import { clamp01, easeInOut } from "../motion/ease";
import { onFrame } from "../page/loop";
import { timeline } from "../page/timeline";
import { onTrack } from "../page/track";
import { contentOf } from "../page/tracks";
import { copy } from "./time/copy";
import type { SectionDef } from "./types";

/**
 * time (Pen Kyuhw): h2, the two columns (for reviewers / for CI), two figures and the CI bars, all in the text column;
 * the flat bar of metal rests low right. Reveal: h2 on enter, the columns, then the figures and the bars together, all
 * in the first SHRINK_FROM of the content phase; over the rest of it (the glide) the molten bar shrinks from the full
 * run's width (389.5 s) to this change's (4.1 s), its label counting down with it: a scrub, reversible. Narrow: the
 * bars' own way through the viewport drives it (VIEW_FROM -> VIEW_TO of the viewport height).
 */
const heights = { final: 900 } as const;
export const SHRINK_FROM = 0.55;
export const VIEW_FROM = 0.85;
export const VIEW_TO = 0.45;

export const time: SectionDef = {
  key: "time",
  states: ["final"],
  defaultState: "final",
  heights,
  mount(root, opts) {
    const b = copy.bars;
    const bar = (cls: string, width: number) => h("i", { class: `time__bar ${cls}`, style: `width: ${width}px`, "aria-hidden": "true" });
    const changeBar = bar("time__bar--change", b.changeWidth);
    const changeLabel = h("span", { class: "time__bar-label" }, b.change.label(b.change.seconds.toFixed(1)));
    const bars = h(
      "div",
      { class: "time__bars", "data-i": 4, role: "img", "aria-label": `${b.full.label(String(b.full.seconds))}; ${b.change.label(String(b.change.seconds))}` },
      h("div", { class: "time__bar-row" }, bar("time__bar--full", b.width), h("span", { class: "time__bar-label" }, b.full.label(b.full.seconds.toFixed(1)))),
      h("div", { class: "time__bar-row" }, changeBar, changeLabel),
    );
    const figs = h("div", { class: "figs" }, ...copy.figures.map((f, i) => withI(Figure(f), 2 + i)));
    const text = h(
      "div",
      { class: "col-text", "data-reveal": "", "data-span": `0,${SHRINK_FROM}` },
      h("h2", { class: "t-h2", "data-i": 0 }, copy.title),
      h("div", { class: "time__cols", "data-i": 1 }, ...copy.columns.map((c) => h("div", { class: "time__col" }, h("p", { class: "t-label t-label--molten" }, c.label), h("p", { class: "t-body" }, c.body)))),
      figs,
      bars,
    );
    const el = h(
      "section",
      { class: "sec sec-time", "data-section": "time", "aria-label": copy.title },
      h("div", { class: "grid" }, text, h("div", { class: "col-free" }, h("div", { class: "col-free__forge" }))),
    );
    root.replaceChildren(el);
    if (opts.settled) return;

    // t 0 = the full run (560 px, 389.5 s) .. 1 = this change (6 px, 4.1 s)
    let last = -1;
    const render = (t: number) => {
      const k = easeInOut(t);
      if (Math.abs(k - last) < 1e-4) return;
      last = k;
      changeBar.style.width = `${(b.width + (b.changeWidth - b.width) * k).toFixed(2)}px`;
      changeLabel.textContent = b.change.label((b.full.seconds + (b.change.seconds - b.full.seconds) * k).toFixed(1));
      el.dataset.shrink = k.toFixed(3);
    };
    if (!opts.narrow) return onTrack("time", (p) => render(clamp01((contentOf(p) - SHRINK_FROM) / (1 - SHRINK_FROM))));
    let top = 0;
    const measure = () => (top = bars.getBoundingClientRect().top + window.scrollY);
    measure();
    const offLayout = timeline.onLayout(measure);
    const offFrame = onFrame((f) => {
      render(clamp01((f.y + VIEW_FROM * f.fit.vh - top) / ((VIEW_FROM - VIEW_TO) * f.fit.vh)));
      return false;
    });
    return () => {
      offLayout();
      offFrame();
    };
  },
};

function withI<T extends HTMLElement>(el: T, i: number): T {
  el.dataset.i = String(i);
  return el;
}
