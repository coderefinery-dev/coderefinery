import { h } from "../dom";
import { onFrame } from "../page/loop";
import { easeOutCubic } from "./ease";
import { isSettled } from "./settled";

/**
 * Beam preset: the molten 3 px line, drawn with scaleX from the left (transform-origin left). One look everywhere
 * (hero underline, step tabs, impact floor, release rule); tone "ash" is the 1 px settled line.
 *
 * - Scroll-driven: put the beam in a reveal group as an item (data-i), or inside an item (it inherits the item's
 *   --p and draws with it).
 * - Clock-driven: `playBeam(el)` (400 ms ease-out on the shared loop).
 * - Scrubbed by your own maths: `setBeam(el, p)`.
 * Settled / reduced motion: always fully drawn.
 */
export type BeamTone = "molten" | "ash" | "seam" | "ingot" | "ember" | "slag";

export function Beam(opts: { tone?: BeamTone; width?: number; thickness?: number; className?: string } = {}): HTMLElement {
  const el = h("i", { class: `beam${opts.className ? ` ${opts.className}` : ""}`, "data-beam": "", "aria-hidden": "true" });
  if (opts.tone && opts.tone !== "molten") el.dataset.tone = opts.tone;
  if (opts.width != null) el.style.width = `${opts.width}px`;
  if (opts.thickness != null) el.style.height = `${opts.thickness}px`;
  return el;
}

export function setBeam(el: HTMLElement, p: number): void {
  el.style.setProperty("--p", String(Math.min(1, Math.max(0, p))));
}

/** Draw a beam on the clock: from its current value (or `from`) to 1. Resolves when drawn. */
export function playBeam(el: HTMLElement, opts: { ms?: number; delay?: number; from?: number } = {}): Promise<void> {
  if (isSettled()) {
    el.style.removeProperty("--p");
    return Promise.resolve();
  }
  const ms = opts.ms ?? 400;
  const from = opts.from ?? 0;
  setBeam(el, from);
  return new Promise((resolve) => {
    let t0 = -1;
    const off = onFrame((f) => {
      if (t0 < 0) t0 = f.now + (opts.delay ?? 0);
      const t = (f.now - t0) / ms;
      setBeam(el, from + (1 - from) * easeOutCubic(Math.max(0, t)));
      if (t < 1) return true;
      off();
      resolve();
      return false;
    });
  });
}
