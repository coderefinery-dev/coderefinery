import "../styles/components/stage-list.css";
import { h } from "../dom";

export interface Stage {
  no: string;
  title: string;
  desc: string;
  time: string;
  counts: string;
  /** badge colour while the stage is not active (the active one is always molten) */
  tone: "ash" | "ember" | "molten";
}

export interface StageListHandle {
  el: HTMLElement;
  /** the time element of stage i (speed counters, tests) */
  time(i: number): HTMLElement;
  /** the footer result ("0.7 % of the full run"), shown or hidden */
  showResult(on: boolean): void;
  /** make stage i (0-based) the active one */
  setActive(i: number): void;
}

/** StageList (spec Q8GK0x): 3 numbered stages, the active one on slab with a molten number box and left rule. */
export function StageList(stages: readonly Stage[], foot: { result: string; source: string }): StageListHandle {
  const rows = stages.map((s, i) => {
    const time = h("div", { class: "stage__time" }, s.time);
    const row = h(
      "li",
      { class: "stage", "data-stage": String(i + 1), "data-tone": s.tone },
      h("span", { class: "stage__edge" }),
      h("span", { class: "stage__badge" }, s.no),
      h("div", { class: "stage__text" }, h("div", { class: "stage__title" }, s.title), h("div", { class: "stage__desc" }, s.desc)),
      h("div", { class: "stage__nums" }, time, h("div", { class: "stage__counts" }, s.counts)),
    );
    return { row, time };
  });
  const result = h("div", { class: "stages__result" }, foot.result);
  const el = h(
    "div",
    { class: "stages" },
    h("ol", { class: "stages__list" }, ...rows.map((r) => r.row)),
    h("div", { class: "stages__foot" }, result, h("div", { class: "stages__source" }, foot.source)),
  );
  return {
    el,
    time: (i) => rows[i]!.time,
    showResult: (on) => void (result.style.opacity = on ? "1" : "0"),
    setActive: (i) => rows.forEach((r, k) => r.row.toggleAttribute("data-active", k === i)),
  };
}
