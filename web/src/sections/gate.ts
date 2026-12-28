import "../styles/sections/gate.css";
import { Terminal } from "../components/terminal";
import { h } from "../dom";
import type { LampEventDetail } from "../motion/lamp";
import { copy } from "./gate/copy";
import type { SectionDef } from "./types";

/**
 * gate (Pen xWPqD): the text column only (h2, lead, the ratchet with its caption, body, the decide command, the note);
 * the whole free column stays clean for the block. Reveal: h2 on enter, the lead, then the ratchet rows in order (the
 * FAIL row's lamp flares and the forge's light sweeps the block, src/page/forge), the floor steps down to 288, then
 * the decision lines.
 */
const heights = { final: 900 } as const;
const FLOOR_STEP_MS = 140;

export const gate: SectionDef = {
  key: "gate",
  states: ["final"],
  defaultState: "final",
  heights,
  mount(root, opts) {
    const r = copy.ratchet;
    const term = Terminal({ lines: r.lines, caption: r.caption, label: r.label });
    term.el.classList.add("gate__ratchet");
    term.box.dataset.i = "2";
    term.lines.forEach((l, i) => (l.dataset.i = (2 + (i + 1) / (term.lines.length + 2)).toFixed(3)));
    if (term.caption) term.caption.dataset.i = "2.95";
    const fail = term.lines[r.failRow]!;
    fail.dataset.lamp = "fail";
    const text = h(
      "div",
      { class: "col-text", "data-reveal": "" },
      h("h2", { class: "t-h2", "data-i": 0 }, copy.title),
      h("p", { class: "t-lead w-700", "data-i": 1 }, copy.lead),
      term.el,
      h("p", { class: "t-body w-700", "data-i": 3 }, copy.body),
      h("p", { class: "t-code", "data-i": 4 }, copy.command),
      h("p", { class: "t-note w-640", "data-i": 5 }, copy.note),
    );
    const el = h(
      "section",
      { class: "sec sec-gate", "data-section": "gate", "aria-label": copy.title },
      h("div", { class: "grid" }, text, h("div", { class: "col-free" }, h("div", { class: "col-free__forge" }))),
    );
    root.replaceChildren(el);
    if (opts.settled) return;

    // the floor steps down (290 -> 289 -> 288) when its row lights; it is back at 290 while the row is off
    const floor = term.lines[r.floorRow]!;
    const final = floor.textContent ?? "";
    const at = (v: number) => final.replace(String(r.floor.to), String(v));
    let timers: number[] = [];
    const onLamp = (e: Event) => {
      const on = (e as CustomEvent<LampEventDetail>).detail.on;
      timers.forEach(clearTimeout);
      timers = [];
      if (!on) {
        floor.textContent = at(r.floor.from);
        return;
      }
      for (let v = r.floor.from, k = 0; v >= r.floor.to; v--, k++) timers.push(window.setTimeout(() => (floor.textContent = at(v)), k * FLOOR_STEP_MS));
    };
    floor.textContent = at(r.floor.from);
    floor.addEventListener("lamp", onLamp);
    return () => {
      floor.removeEventListener("lamp", onLamp);
      timers.forEach(clearTimeout);
    };
  },
};
