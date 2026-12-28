import { isSettled } from "./settled";

const RADIUS = 120; // px: glow starts this far from the border, full at the edge
const MAGNET = 6; // px max pull toward the pointer

/**
 * Proximity glow + magnet for every `[data-proximity]` element under `root`.
 * Sets --prox-a (angle of the pointer, deg) and --prox-i (0..1 by distance) on the element; CSS draws the arc
 * (src/styles/components.css) and the fill glow. The element eases up to 6 px toward the pointer and springs back.
 * `data-magnet="off"` keeps the glow but not the pull (the step tabs). Keyboard focus shows the full arc (CSS). Touch pointers are ignored. Settled / reduced motion: no tracking;
 * an element may carry data-rest-angle / data-rest-intensity to show a fixed arc (used to match design frames).
 * Returns a dispose function.
 */
export function initProximity(root: ParentNode = document, opts: { settled?: boolean } = {}): () => void {
  const els = [...root.querySelectorAll<HTMLElement>("[data-proximity]")];
  if (isSettled(opts.settled)) {
    for (const el of els) {
      if (el.dataset.restAngle) el.style.setProperty("--prox-a", `${el.dataset.restAngle}deg`);
      if (el.dataset.restIntensity) el.style.setProperty("--prox-i", el.dataset.restIntensity);
    }
    return () => {};
  }
  let pending: PointerEvent | null = null;
  let raf = 0;
  const update = () => {
    raf = 0;
    const e = pending;
    if (!e) return;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right);
      const dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
      const dist = Math.hypot(dx, dy);
      const i = Math.max(0, Math.min(1, 1 - dist / RADIUS));
      // 0deg of the conic gradient points up; atan2 gives 0 = right
      const angle = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90;
      el.style.setProperty("--prox-a", `${angle.toFixed(1)}deg`);
      el.style.setProperty("--prox-i", i.toFixed(3));
      if (el.dataset.magnet === "off") continue;
      const len = Math.hypot(e.clientX - cx, e.clientY - cy) || 1;
      const pull = MAGNET * i;
      el.style.transform = i > 0 ? `translate(${(((e.clientX - cx) / len) * pull).toFixed(2)}px, ${(((e.clientY - cy) / len) * pull).toFixed(2)}px)` : "";
      el.style.transition = i > 0 ? "transform 90ms ease-out" : "transform 320ms cubic-bezier(.34,1.56,.64,1)";
    }
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    pending = e;
    if (!raf) raf = requestAnimationFrame(update);
  };
  const onLeave = () => {
    pending = null;
    for (const el of els) {
      el.style.setProperty("--prox-i", "0");
      el.style.transform = "";
      el.style.transition = "transform 320ms cubic-bezier(.34,1.56,.64,1)";
    }
  };
  window.addEventListener("pointermove", onMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  return () => {
    window.removeEventListener("pointermove", onMove);
    document.documentElement.removeEventListener("pointerleave", onLeave);
    if (raf) cancelAnimationFrame(raf);
  };
}
