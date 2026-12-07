import "../styles/sections/steps.css";
import { h } from "../dom";
import { StepTabs, type SelectHow } from "../components/step-tabs";
import { buildBody } from "./steps/body";
import { copy } from "./steps/copy";
import { mountNarrow } from "./steps/narrow";
import { BODY_FROM, runStage } from "./steps/stage";
import type { SectionDef } from "./types";

/**
 * steps: five steps, one at a time (pinned). Pen nodes Y8aaGd (01), NWno5 "Steps" (02), mvBRM (03), Xag6y (04),
 * cYBhH (05); spec f0wSd (pin + keyframes + motion), QHCCz (block), Q8GK0x (StepTabs, FindingRow, StatusPill,
 * HoldStamp). Copy: ./steps/copy.ts.
 *
 * Three renders:
 * - frame (frame.html, state 0k): keyframe k exactly. State 02 is the page frame's block, which has no title row.
 * - live page: title + tabs over a stage holding all five bodies in one grid cell (stage height = the tallest step,
 *   bodies top-aligned under the tabs). Content phase: title (main), note and tabs reveal in its first part, step 01's
 *   body in the rest; the hold drives the active step (./steps/stage.ts).
 * - settled page (?settled=1 / reduced motion): no pin; the five steps stacked, each under its own tab row.
 * - narrow page (live or settled, ./steps/narrow.ts): no hold; one tab rail (a horizontal scroller, an index: a tap
 *   scrolls to the step), then the five steps stacked, each under its own step mark; live, each step reveals as it
 *   comes into view and the step in view drives the rail and the forge.
 */
const heights = { "01": 821, "02": 725, "03": 721, "04": 803, "05": 803 } as const;
const KEY = "steps";

const head = (attrs: Record<string, string> = {}) =>
  h(
    "header",
    { class: "steps__head", ...attrs },
    h("h2", { class: "steps__title", "data-i": "0" }, copy.title),
    h("p", { class: "steps__note", "data-i": "1" }, copy.note),
  );

export const steps: SectionDef = {
  key: KEY,
  states: ["01", "02", "03", "04", "05"],
  defaultState: "01",
  heights,
  // the hold: 5 steps x 80 % of the viewport height of scroll; one snap point at the centre of each step (spec f0wSd)
  hold: { length: (v) => 5 * 0.8 * v.vh, snap: [0.1, 0.3, 0.5, 0.7, 0.9] },
  mount(root, opts) {
    const state = opts.state ?? this.defaultState;
    const onPage = root.matches(".slot__box");
    const el = h("section", { class: "sec sec-steps", "data-section": KEY, "aria-label": copy.title });
    root.replaceChildren(el);

    if (opts.narrow) return mountNarrow(el, head(), !opts.settled);

    if (opts.settled && !onPage) {
      // frame.html: one keyframe
      const k = Number(state);
      el.dataset.mode = "frame";
      el.dataset.state = state;
      if (state !== "02") el.append(head());
      const tabs = StepTabs({ tabs: copy.tabs, active: k, doneLabel: copy.done, label: copy.tabsLabel, role: "nav" });
      el.append(tabs.el, buildBody(copy.steps[k - 1]!, k).el);
      return;
    }

    if (opts.settled) {
      // reduced motion / ?settled=1: the five steps stacked, each under its own tab row
      el.dataset.mode = "stacked";
      el.append(head());
      copy.steps.forEach((step, i) => {
        const k = i + 1;
        const tabs = StepTabs({
          tabs: copy.tabs,
          active: k,
          doneLabel: copy.done,
          label: copy.tabsLabel,
          role: "nav",
          onSelect: (to) => el.querySelector<HTMLElement>(`[data-stack="${to}"]`)?.scrollIntoView({ block: "start" }),
        });
        el.append(h("div", { class: "steps__stack", "data-stack": k }, tabs.el, buildBody(step, k).el));
      });
      return;
    }

    // live page: the stage
    el.dataset.mode = "live";
    let select = (_k: number, _how: SelectHow) => {};
    const tabs = StepTabs({
      tabs: copy.tabs,
      active: 1,
      doneLabel: copy.done,
      label: copy.tabsLabel,
      id: KEY,
      onSelect: (k, how) => select(k, how),
    });
    tabs.el.dataset.i = "2";
    const bodies = copy.steps.map((s, i) => buildBody(s, i + 1, { id: `${KEY}-panel-${i + 1}`, labelledBy: `${KEY}-tab-${i + 1}` }));
    const stage = h("div", { class: "steps__stage" }, ...bodies.map((b) => b.el));
    const top = h("div", { class: "steps__top", "data-reveal": "", "data-span": `0,${BODY_FROM}` }, head({}), tabs.el);
    // the reveal items are the title, the note and the tab rail (data-i 0..2), in the first part of the content phase
    el.append(top, stage);
    const run = runStage({ key: KEY, section: el, rail: tabs.el, stage, tabs, bodies });
    select = run.select;
    return run.dispose;
  },
};
