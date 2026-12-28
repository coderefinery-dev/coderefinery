/**
 * Adaptive render scale of the forge canvas (buffer px per CSS px).
 *
 * - Starts at 1 (full CSS resolution, independent of devicePixelRatio), may go up to min(devicePixelRatio, MAX_SCALE)
 *   and down to MIN_SCALE.
 * - Cost probe: every PROBE_EVERY draws the forge drains the GPU queue, then times one draw + a one-pixel readback (waits for the GPU work of that frame; gl.finish() returns early in Chrome).
 *   EXT_disjoint_timer_query would be cheaper, but browsers no longer expose it to the web.
 * - Decision on a stable trend only: the median of the last WINDOW probes against the budget. Over BUDGET_MS: step
 *   down (straight to the scale whose predicted cost fits; the cost grows with the pixel count, k^2); when the
 *   predicted cost one STEP up stays under HEADROOM x the budget: one step up. The gap between the two thresholds is
 *   the hysteresis; never every frame, and after a change the window starts over. The budget is per draw, so the same
 *   scale holds at the idle 30 fps and while scrolling (no visible resolution switch between the two).
 */
export const MIN_SCALE = 0.8;
export const MAX_SCALE = 1.5;
export const START_SCALE = 1;
/**
 * The narrow page (phones, tablets): the canvas never renders above NARROW_MAX_SCALE buffer px per CSS px and may go
 * down to NARROW_MIN_SCALE; it starts at the cap. The probe and the budget are the same.
 */
export const NARROW_MAX_SCALE = 0.75;
export const NARROW_MIN_SCALE = 0.5;
/** a draw must stay under this, ms */
export const BUDGET_MS = 10;
/** step up only when the cost at the next scale would still be well inside the budget */
export const HEADROOM = 0.75;
export const STEP = 0.1;
export const PROBE_EVERY = 15;
export const WINDOW = 5;

export interface Resolution {
  /** current render scale */
  readonly k: number;
  /** median cost of the last window, ms (0 before the first window) */
  readonly cost: number;
  /** should this draw be timed? (every PROBE_EVERY draws) */
  probe(): boolean;
  /** report a timed draw; returns true when the scale changed (resize the canvas) */
  report(ms: number): boolean;
}

export function createResolution(dpr = window.devicePixelRatio || 1, narrow = false): Resolution {
  const min = narrow ? NARROW_MIN_SCALE : MIN_SCALE;
  const max = narrow ? NARROW_MAX_SCALE : Math.max(MIN_SCALE, Math.min(dpr, MAX_SCALE));
  let k = Math.min(START_SCALE, max);
  let n = 0;
  let cost = 0;
  let samples: number[] = [];
  return {
    get k() {
      return k;
    },
    get cost() {
      return cost;
    },
    probe() {
      // skip the very first draws (shader warm-up), then every PROBE_EVERY
      return ++n > 3 && n % PROBE_EVERY === 0;
    },
    report(ms) {
      samples.push(ms);
      if (samples.length < WINDOW) return false;
      const sorted = [...samples].sort((a, b) => a - b);
      cost = sorted[Math.floor(sorted.length / 2)]!;
      samples = [];
      const up = Math.min(max, +(k + STEP).toFixed(2));
      let next = k;
      // down: straight to the scale whose predicted cost fits (cost ~ k^2), at least one step
      if (cost > BUDGET_MS) next = Math.max(min, Math.min(+(k - STEP).toFixed(2), +(Math.floor((k * Math.sqrt(BUDGET_MS / cost)) / STEP) * STEP).toFixed(2)));
      else if (up > k && cost * (up / k) ** 2 < BUDGET_MS * HEADROOM) next = up;
      if (next === k) return false;
      k = next;
      return true;
    },
  };
}
