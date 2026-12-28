import { publish, type SectionSpan } from "./timeline";
import type { Fit } from "./fit";

/**
 * The one shared requestAnimationFrame loop of the live page. The glide (auto-scroll), the tracks, reveal, the
 * walkthrough stage, the time bars and the forge register a frame function; the loop runs while the page scrolls, the layout changed,
 * or a participant asks for another frame (returns true). The forge is an "ambient" participant: it keeps the loop
 * alive (the shader is always animated) but does not count as movement (`Frame.busy`).
 * Order: before-frame hooks (the glide writes this frame's scroll position), publish, then frame functions in
 * registration order.
 */
export interface Frame {
  /** rAF timestamp, ms */
  now: number;
  /** seconds since the previous frame, clamped to MAX_DT (a tab switch or a long frame never becomes a jump) */
  dt: number;
  /** scrollY, page px */
  y: number;
  /** did scrollY change since the previous frame */
  scrolled: boolean;
  /** something other than ambient participants is moving (scroll this frame, a glide, a follower, a tween) */
  busy: boolean;
  fit: Fit;
  spans: readonly SectionSpan[];
}
export type FrameFn = (f: Frame) => boolean | void;
export type BeforeFn = (now: number) => boolean | void;

export const MAX_DT = 0.05;
/** time constant of the followers that smooth scroll-driven values (reveal): wheel steps glide, ~90 ms lag */
export const SMOOTH_TAU = 0.09;
/** frame-rate independent follower step: v += (target - v) * follow(dt) */
export const follow = (dt: number, tau = SMOOTH_TAU) => 1 - Math.exp(-dt / tau);

interface Entry {
  fn: FrameFn;
  ambient: boolean;
}
const fns: Entry[] = [];
const before: BeforeFn[] = [];
let raf = 0;
let lastT = 0;
let lastY = Number.NaN;
let wasBusy = true;

function tick(now: number) {
  raf = 0;
  const dt = lastT ? Math.min(MAX_DT, Math.max(0, (now - lastT) / 1000)) : 1 / 60;
  lastT = now;
  let busy = false;
  for (const fn of [...before]) if (fn(now)) busy = true;
  const st = publish(window.scrollY);
  const scrolled = st.y !== lastY;
  const f: Frame = { now, dt, y: st.y, scrolled, busy: busy || scrolled || wasBusy, fit: st.fit, spans: st.spans };
  lastY = st.y;
  let more = busy;
  let ambient = false;
  for (const e of [...fns]) {
    if (!e.fn(f)) continue;
    if (e.ambient) ambient = true;
    else more = true;
  }
  wasBusy = more;
  if (more || ambient) raf = requestAnimationFrame(tick);
  else lastT = 0;
}

/** Ask for a frame (idempotent within a frame). */
export function requestFrame(): void {
  if (!raf) raf = requestAnimationFrame(tick);
}

/** Register a frame function; returns the unregister function. `ambient`: its "more" does not make the page busy. */
export function onFrame(fn: FrameFn, opts: { ambient?: boolean } = {}): () => void {
  const e: Entry = { fn, ambient: !!opts.ambient };
  fns.push(e);
  requestFrame();
  return () => {
    const i = fns.indexOf(e);
    if (i >= 0) fns.splice(i, 1);
  };
}

/** Register a hook that runs before the frame publishes the scroll position (the glide); true = keep running. */
export function onBeforeFrame(fn: BeforeFn): () => void {
  before.push(fn);
  requestFrame();
  return () => {
    const i = before.indexOf(fn);
    if (i >= 0) before.splice(i, 1);
  };
}
