import { h } from "../dom";
import { isSettled } from "../motion/settled";

/** a terminal line: its text (spaces kept as written; "" = a blank line) and its tone */
export interface TermLine {
  text: string;
  /** text (chalk, default), ash (comments), fail (survivors, FAIL rows), pass (PASS rows, fix lines) */
  tone?: "text" | "ash" | "fail" | "pass";
}

export interface TerminalApi {
  el: HTMLElement;
  /** the line elements, in order (each one a lamp: `data-lamp="line"`) */
  lines: HTMLElement[];
  /** the box (the lines' parent) */
  box: HTMLElement;
  caption: HTMLElement | null;
}

/**
 * Terminal (README "Terminal"): #0E0F12 fill, a seam hairline, Geist Mono 14 lines with gap 4, and a small caption
 * under it ("example · …", "captured · …"). Every line is a lamp: inside a reveal item it waits in ash and lights in
 * its tone when the item has entered; outside one, or settled, it is on. On the narrow page the box scrolls sideways.
 */
export function Terminal(o: { lines: readonly TermLine[]; caption?: string; label?: string }): TerminalApi {
  const lines = o.lines.map((l) =>
    h("span", { class: "term__line", "data-lamp": "line", "data-tone": l.tone && l.tone !== "text" ? l.tone : undefined }, l.text || " "),
  );
  const box = h("div", { class: "term", role: "group", "aria-label": o.label ?? "terminal output", "data-scroller": "" }, ...lines);
  const caption = o.caption ? h("figcaption", { class: "term__cap" }, o.caption) : null;
  return { el: h("figure", { class: "term-fig" }, box, caption), lines, box, caption };
}

/** typing speed of the hero's terminal: the whole output takes about TYPE_MS */
export const TYPE_MS = 1200;

/**
 * Type the lines once (the hero's load entrance): command lines (starting with "$ ") type character by character,
 * output lines appear whole when reached; the clock is shared by length so the whole block takes `ms`. The text stays
 * in the DOM (each line is clipped to its typed characters). Settled: nothing (the lines are whole). Resolves when
 * done; `cancel()` shows everything at once.
 */
export function typeLines(lines: readonly HTMLElement[], opts: { ms?: number; delay?: number } = {}): { done: Promise<void>; cancel(): void } {
  if (isSettled()) return { done: Promise.resolve(), cancel() {} };
  const ms = opts.ms ?? TYPE_MS;
  // weights: a command line costs its characters, an output line (or a blank) one step
  const steps = lines.map((l) => {
    const t = l.textContent ?? "";
    return t.startsWith("$ ") ? t.length : 1;
  });
  const total = steps.reduce((a, b) => a + b, 0);
  for (const l of lines) {
    l.dataset.typing = "";
    l.style.setProperty("--t", "0");
  }
  let raf = 0;
  let resolve = () => {};
  const done = new Promise<void>((r) => (resolve = r));
  const finish = () => {
    cancelAnimationFrame(raf);
    for (const l of lines) {
      delete l.dataset.typing;
      l.style.removeProperty("--t");
    }
    resolve();
  };
  const t0 = performance.now() + (opts.delay ?? 0);
  const frame = (now: number) => {
    let budget = Math.max(0, ((now - t0) / ms) * total);
    for (let i = 0; i < lines.length; i++) {
      const n = steps[i]!;
      const typed = Math.min(n, Math.floor(budget));
      budget -= n;
      const line = lines[i]!;
      const len = (line.textContent ?? "").length || 1;
      line.style.setProperty("--t", n === 1 ? (typed >= 1 ? "1" : "0") : (typed / len).toFixed(4));
    }
    if (now - t0 >= ms) finish();
    else raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return { done, cancel: finish };
}
