/**
 * Lamp preset: an element whose colour (or fill) switches on from ash 30 % to its tone. Markup:
 * `data-lamp="pass|fail|cta|line|hot"` on the element that carries the colour; paint with `color: var(--lamp-c)` /
 * `background: var(--lamp-c)` (src/styles/motion.css). Terminal lines set their own tone (components.css).
 *
 * Inside a reveal item a lamp waits (`data-lamp-wait`, set by reveal.ts) and switches on when the item's reveal
 * completes (120 ms; off 80 ms), off again when the reader scrolls back. Outside a reveal item, or settled, it is on.
 * A lamp that marks itself `data-lamp-own` is skipped by reveal.ts: its section switches it (the hero's CTA lamp,
 * after the terminal has typed).
 *
 * Every switch dispatches a bubbling `lamp` event (detail `{ on }`) on the lamp, so a section or the forge can react
 * (the gate's floor steps down, the forge's light sweeps the block when the FAIL lamp lands).
 */
export interface LampEventDetail {
  on: boolean;
}

/** Switch one lamp (or every lamp inside `el`, el included) on or off. */
export function lampOn(el: Element, on: boolean): void {
  const lamps = el.matches("[data-lamp]") ? [el, ...el.querySelectorAll("[data-lamp]")] : [...el.querySelectorAll("[data-lamp]")];
  for (const l of lamps) {
    if (l.hasAttribute("data-on") === on) continue;
    l.toggleAttribute("data-on", on);
    l.dispatchEvent(new CustomEvent<LampEventDetail>("lamp", { bubbles: true, detail: { on } }));
  }
}
