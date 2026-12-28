import { SourceLink } from "../../components/source-link";
import { Terminal } from "../../components/terminal";
import { h } from "../../dom";
import { copy, type Beat } from "./copy";

/** One beat of the walkthrough: its text (column part) and its output block (free column part). */
export interface BeatParts {
  k: number;
  /** h3, command, sentence, reviewer line (+ source): under the rail */
  text: HTMLElement;
  /** the captured output and its caption: bottom of the free column */
  out: HTMLElement;
  /** in reading order: h3, command, body, note, (source), the output box, its caption */
  items: HTMLElement[];
  /** the output lines, in order (lamps: each lights in its tone) */
  lamps: HTMLElement[];
}

export function buildBeat(b: Beat, k: number, ids: { panel?: string; tab?: string } = {}): BeatParts {
  const h3 = h("h3", { class: "t-h3 w-700" }, b.title);
  const cmd = h("p", { class: "t-code" }, b.command);
  const body = h("p", { class: "t-body w-700" }, b.body);
  const note = h("p", { class: "t-note w-640" }, b.note);
  const src = b.source ? h("p", { class: "wt__src" }, SourceLink(b.source)) : null;
  const text = h("div", { class: "wt__text", "data-beat": k, id: ids.panel, role: ids.panel ? "tabpanel" : undefined, "aria-labelledby": ids.tab }, h3, cmd, body, note, src);
  const term = Terminal({ lines: b.terminal.lines, caption: b.terminal.caption, label: b.terminal.label });
  if (b.key === "refine") term.lines[copy.zeroKillLine]!.dataset.dim = "";
  const out = h("div", { class: "wt__out", "data-beat": k }, term.el);
  const items = [h3, cmd, body, note, ...(src ? [src] : []), term.box, ...(term.caption ? [term.caption] : [])];
  return { k, text, out, items, lamps: term.lines.filter((l) => (l.textContent ?? "").trim() !== "") };
}
