import { isSettled } from "../motion/settled";
import { onFrame } from "./loop";
import { progressOf, timeline } from "./timeline";
import { HOLD_END, LEAVE_RISE, phaseOf } from "./tracks";

/**
 * The content track at run time (live page; src/page/tracks.ts has the model and the constants):
 * - every slot carries `data-phase` (before | enter | content | hold | leave | after) and `data-p` (P, 3 decimals);
 * - the leave: the box fades out and rises LEAVE_RISE px over P 0.9 -> 1 (not the last section: the page ends at its
 *   0.9); past 1 the stage is hidden (the next one covers it);
 * Sections read their P with `onTrack(key, fn)`.
 */
export function initTrack(): () => void {
  const written = new Map<string, string>();
  const set = (el: HTMLElement, k: string, prop: string, v: string) => {
    const id = `${el.dataset.sectionRoot ?? el.dataset.box}:${k}`;
    if (written.get(id) === v) return;
    written.set(id, v);
    if (prop.startsWith("data-")) el.setAttribute(prop, v);
    else el.style.setProperty(prop, v);
  };
  const els = new Map<string, { slot: HTMLElement; box: HTMLElement }>();
  const find = (key: string) => {
    let e = els.get(key);
    if (!e || !e.slot.isConnected) {
      const slot = document.querySelector<HTMLElement>(`[data-section-root="${key}"]`);
      const box = slot?.querySelector<HTMLElement>(".slot__box");
      if (!slot || !box) return null;
      e = { slot, box };
      els.set(key, e);
    }
    return e;
  };
  return onFrame((f) => {
    f.spans.forEach((s, i) => {
      const e = find(s.key);
      if (!e) return;
      const { slot, box } = e;
      const p = progressOf(s, f.y);
      set(slot, "phase", "data-phase", phaseOf(p));
      set(slot, "p", "data-p", p.toFixed(3));
      const last = i === f.spans.length - 1;
      const t = last ? 0 : Math.min(1, Math.max(0, (p - HOLD_END) / (1 - HOLD_END)));
      set(box, "opacity", "opacity", t === 0 ? "" : (1 - t).toFixed(4));
      set(box, "translate", "translate", t === 0 ? "" : `0 ${(-LEAVE_RISE * t).toFixed(2)}px`);
      set(slot, "visibility", "visibility", !last && p >= 1 ? "hidden" : "");
    });
  });
}

/**
 * Call fn(P) with a section's track progress (0..1, linear per phase, unsmoothed) whenever it changes, and once right
 * away. Settled / reduced motion: never called (render the final state). Returns the unsubscribe function.
 */
export function onTrack(key: string, fn: (p: number) => void): () => void {
  if (isSettled()) return () => {};
  let last = Number.NaN;
  return onFrame((f) => {
    const s = f.spans.find((x) => x.key === key);
    if (!s) return;
    const p = progressOf(s, f.y);
    if (p !== last) {
      last = p;
      fn(p);
    }
  });
}

/** Current P of a section (0 when unknown). */
export function getTrack(key: string): number {
  const s = timeline.span(key);
  const st = timeline.state;
  return s && st ? progressOf(s, st.y) : 0;
}
