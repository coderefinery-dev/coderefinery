import { onFrame } from "./loop";

/**
 * Scroll progress bar (live page only): a thin molten line fixed at the top of the viewport, filled by
 * scrollY / max scroll, with a tick where each section's stage arrives. It tells the reader that scrolling drives the
 * page (and that there is no need to rush it). Decorative: the native scroll position is the accessible state.
 */
export function initProgress(): () => void {
  const bar = document.createElement("div");
  bar.className = "progress";
  bar.setAttribute("aria-hidden", "true");
  const fill = document.createElement("div");
  fill.className = "progress__fill";
  bar.append(fill);
  document.body.append(bar);

  let lastP = -1;
  let lastTicks = "";
  const off = onFrame((f) => {
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    const p = Math.min(1, Math.max(0, f.y / max));
    if (Math.abs(p - lastP) > 1e-4) {
      fill.style.transform = `scaleX(${p})`;
      lastP = p;
    }
    // ticks at each section's arrival (skip the hero, which is the start)
    const at = f.spans.slice(1).map((s) => Math.min(1, s.top / max));
    const key = at.map((a) => a.toFixed(4)).join(",");
    if (key !== lastTicks) {
      lastTicks = key;
      bar.querySelectorAll(".progress__tick").forEach((t) => t.remove());
      for (const a of at) {
        const t = document.createElement("span");
        t.className = "progress__tick";
        t.style.left = `${a * 100}%`;
        bar.append(t);
      }
    }
    for (const t of bar.querySelectorAll<HTMLElement>(".progress__tick")) t.classList.toggle("is-past", parseFloat(t.style.left) / 100 <= p);
  });
  return () => {
    off();
    bar.remove();
  };
}
