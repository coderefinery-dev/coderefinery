/**
 * Lamp preset: a status pill (square + word) switches on from ash 30 % to its tone; only FAIL and STOP glow.
 * Markup: `data-lamp="pass|warn|fail|stop|neutral"` on the element that carries the colour; paint with
 * `color: var(--lamp-c)` / `background: var(--lamp-c)` and `box-shadow: var(--lamp-glow)` (src/styles/motion.css).
 *
 * Inside a reveal item a lamp waits (`data-lamp-wait`, set by reveal.ts) and switches on when the item's reveal
 * completes (120 ms; off 80 ms), off again when the reader scrolls back. Outside a reveal item, or settled, it is on.
 */
export type LampTone = "pass" | "warn" | "fail" | "stop" | "neutral";

/** Switch one lamp (or every lamp inside `el`, el included) on or off. */
export function lampOn(el: Element, on: boolean): void {
  const lamps = el.matches("[data-lamp]") ? [el, ...el.querySelectorAll("[data-lamp]")] : [...el.querySelectorAll("[data-lamp]")];
  for (const l of lamps) l.toggleAttribute("data-on", on);
}
