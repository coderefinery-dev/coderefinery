import "../styles/components/code-panel.css";
import { h } from "../dom";
import { drawBox } from "../motion/draw";

export type Role = "plain" | "ash" | "chalk" | "molten" | "symbol" | "value" | "level";
/** a token: its text (spaces included, rendered as written) and its syntax role */
export type Tok = readonly [text: string, role: Role];

export interface CodePanelOpts {
  /** "code" (default): slab panel; "diff": coke panel, ingot added lines on tint.ingot, +n in the header */
  variant?: "code" | "diff";
  /** path header: file and the tag at the right ("CI", "+1") */
  head?: { file: string; tag: string };
  /** lines of tokens; an empty line is a blank line */
  lines: readonly (readonly Tok[])[];
  /** code font size, px (default 14) */
  size?: number;
  /** facts table under the code: flag -> meaning */
  facts?: readonly { flag: string; text: string }[];
  /**
   * Reveal wiring (items of the section's reveal group). `i` is the panel's own `data-i` (drawBox border item, or the
   * tint wipe for the diff body); the header is i + 1, the code lines of a "code" panel come right after it
   * (i + 1 + a fraction each), the fact rows are i + 2, i + 3, ...; a diff's lines fade with its tint wipe.
   */
  reveal?: { i: number; draw?: { stroke: string; ground: string } };
}

const line = (toks: readonly Tok[], i?: number) =>
  h(
    "div",
    { class: "code__line", "data-code-line": "", "data-i": i },
    ...(toks.length ? toks.map(([t, role]) => h("span", { class: "tok", "data-role": role }, t)) : [h("span", { class: "tok" }, " ")]),
  );

/** CodePanel (spec Q8GK0x): path header + code (+ facts); diff variant for a decisions.jsonl style change. */
export function CodePanel(o: CodePanelOpts): HTMLElement {
  const variant = o.variant ?? "code";
  const rv = o.reveal;
  const body = h("div", { class: "code__body", "data-scroller": "" });
  if (o.size) body.style.setProperty("--code-size", `${o.size}px`);
  if (variant === "diff") {
    if (rv) body.dataset.i = String(rv.i + 1);
    body.append(...o.lines.map((l) => line(l)));
  } else if (rv) {
    body.append(...o.lines.map((l, k) => line(l, rv.i + 1 + (k + 1) / (o.lines.length + 1))));
  } else body.append(...o.lines.map((l) => line(l)));

  const head = o.head
    ? h("div", { class: "code__head", "data-i": rv && variant === "code" ? rv.i + 1 : undefined }, h("span", { class: "code__file" }, o.head.file), h("span", { class: "code__tag" }, o.head.tag))
    : null;
  const facts = o.facts
    ? h(
        "div",
        { class: "code__facts" },
        ...o.facts.map((f, k) => h("div", { class: "code__fact", "data-i": rv ? rv.i + 2 + k : undefined }, h("span", { class: "code__flag" }, f.flag), h("span", { class: "code__fact-text" }, f.text))),
      )
    : null;
  const el = h("div", { class: variant === "diff" ? "code code--diff" : o.head ? "code" : "code code--plain", "data-i": rv && variant === "code" ? rv.i : undefined }, head, body, facts);
  if (rv?.draw && variant === "code") drawBox(el, { stroke: rv.draw.stroke, width: 1, ground: rv.draw.ground });
  return el;
}
