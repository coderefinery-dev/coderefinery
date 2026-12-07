/**
 * Global "settled" mode: render every final state immediately, no motion.
 * On when: frame.html (html[data-settled]), `?settled=1`, an explicit option, or prefers-reduced-motion.
 */
export function isSettled(explicit?: boolean): boolean {
  if (explicit) return true;
  if (typeof document === "undefined") return true;
  if (document.documentElement.dataset.settled === "1") return true;
  if (new URLSearchParams(location.search).get("settled") === "1") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
