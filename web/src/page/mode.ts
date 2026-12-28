/**
 * Page mode: wide (the 1440 design scaled by S, src/page/fit.ts) or narrow (fluid at the viewport width, phones and
 * tablets). Narrow below NARROW_BELOW px of window width (web/README.md "Narrow mode" has why 1024).
 *
 * The window width (the media query, scrollbar included) decides, so `html[data-narrow]` (CSS) and the scripts never
 * disagree; main.ts rebuilds the page when the width crosses the breakpoint.
 */
export const NARROW_BELOW = 1024;

const query = () => window.matchMedia(`(max-width: ${NARROW_BELOW - 0.02}px)`);

/** Is the page narrow right now? */
export const isNarrow = (): boolean => typeof window !== "undefined" && query().matches;

/** Call fn(narrow) whenever the window crosses the breakpoint; returns the unsubscribe function. */
export function onModeChange(fn: (narrow: boolean) => void): () => void {
  const q = query();
  const on = (e: MediaQueryListEvent) => fn(e.matches);
  q.addEventListener("change", on);
  return () => q.removeEventListener("change", on);
}
