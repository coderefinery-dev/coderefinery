import type { Fit } from "./fit";
import { trackP, type TrackStops } from "./tracks";

/**
 * Page timeline: where every section sits in the document, measured by the shell on resize / layout only (no layout
 * reads per frame). All numbers are page px (document scrollY space) or viewport px, already scaled.
 *
 * Per section (page order):
 * - top / bottom: the slot in the document (tracks: slots overlap by one viewport, the next stage slides over).
 * - block: the scaled height of the section's block (design height x scale).
 * - scale: the scale its box is drawn at (tracks: min(page scale, vh / design height); settled: the page scale).
 * - stops: scroll positions of its phase boundaries (P = 0, 0.2, 0.7, 0.9, 1; src/page/tracks.ts). Settled: all at
 *   the slot top (there is no track).
 * - hold: scroll length of its hold phase, px.
 * - snaps: scroll positions of its snap points inside the hold (SectionDef.hold.snap; the walkthrough), page px.
 */
export interface SectionSpan {
  key: string;
  index: number;
  top: number;
  bottom: number;
  block: number;
  scale: number;
  stops: TrackStops;
  hold: number;
  snaps: readonly number[];
}

export interface TimelineState {
  /** scrollY, page px */
  y: number;
  fit: Fit;
  spans: readonly SectionSpan[];
}

/** P of a section at scroll position y (0 before its runway, 1 after). */
export const progressOf = (s: SectionSpan, y: number): number => trackP(s.stops, y);

type Listener = (state: TimelineState) => void;
const layoutListeners = new Set<Listener>();
let spans: readonly SectionSpan[] = [];
let fit: Fit = { vw: 1440, vh: 900, scale: 1 };
let last: TimelineState | null = null;

export const timeline = {
  /** Current spans (page order). Empty until the page shell has measured. */
  get spans(): readonly SectionSpan[] {
    return spans;
  },
  get fit(): Fit {
    return fit;
  },
  span(key: string): SectionSpan | undefined {
    return spans.find((s) => s.key === key);
  },
  /** Latest published frame state, or null before the first frame. */
  get state(): TimelineState | null {
    return last;
  },
  /** Called after every (re)measure, before the next frame: re-measure your own offsets here. */
  onLayout(fn: Listener): () => void {
    layoutListeners.add(fn);
    return () => layoutListeners.delete(fn);
  },
};

/** Page shell only: new measurements. */
export function setLayout(nextFit: Fit, next: readonly SectionSpan[]): void {
  fit = nextFit;
  spans = next;
  last = { y: window.scrollY, fit, spans };
  for (const fn of layoutListeners) fn(last);
}

/** Frame loop only: publish this frame's scroll position. */
export function publish(y: number): TimelineState {
  last = { y, fit, spans };
  return last;
}
