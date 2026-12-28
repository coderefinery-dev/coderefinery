import { onBeforeFrame, requestFrame } from "./loop";
import { timeline, type SectionSpan } from "./timeline";
import { anchorOf } from "./shell";
import { ABSORB_AFTER_MS, AUTO_EASE, AUTO_MS, CONTENT_END, ENTER_END, FOCUS_QUIET_MS, INPUT_FRESH_MS, SNAP_IDLE_MS, SNAP_MS, WHEEL_GAP_MS, trackY } from "./tracks";

/**
 * The glide: the auto-scroll across a section's content phase (src/page/tracks.ts).
 *
 * - Hero: the page opens at the hero's 0.7 and the hero has no hold, so the first scroll down glides straight to the
 *   next section's 0.7, and scrolling up from that section's start glides back to the top.
 * - Down: when the reader's scroll crosses a section's 0.2, the page glides to its 0.7 (AUTO_MS, ease-in-out, custom
 *   rAF writing scrollTop). Up: crossing 0.7 upward glides back to 0.2. A crossing counts only when the reader moved
 *   the page (wheel, touch, scroll keys) within INPUT_FRESH_MS, never after a focus move, a scrollbar drag, a
 *   programmatic jump or a restore.
 * - It never fights the reader: a wheel in the other direction, a new wheel gesture (after a WHEEL_GAP_MS pause),
 *   touch, any key, a pointer press (the scrollbar) or a resize cancels it at once and the page stays where it is.
 *   The wheel stream that started it (a fling's momentum) is absorbed (preventDefault) until it pauses, and after the
 *   landing for at most ABSORB_AFTER_MS.
 * - Load: no glide; a restored position inside a content phase goes to the nearest of its 0.2 / 0.7 instead.
 * - Beat snap (the walkthrough's hold): when the reader's scroll settles between a hold's snap points, a short glide (SNAP_MS)
 *   to the next point in the direction of the last move (tracks.ts explains why not CSS snap). Same cancel rules.
 */
interface Glide {
  from: number;
  to: number;
  start: number;
  ms: number;
  /** content: across a content phase; snap: to a beat's snap point */
  kind: "content" | "snap";
  dir: 1 | -1;
  key: string;
}

let glide: Glide | null = null;
let lastInput = -Infinity;
let lastWheel = -Infinity;
let quietUntil = 0;
let dragging = false;
/** the wheel stream that was running when the glide started: absorbed until it pauses */
let absorb = false;
let landedAt = -Infinity;
let prevY = Number.NaN;
/** the reader's last move: when, which way, and whether it may end in a beat snap */
let movedAt = 0;
let moveDir: 1 | -1 = 1;
let snapPending = false;
const stats = { started: 0, cancelled: 0, landed: 0, snaps: 0, lastKey: "", lastDir: 0 };

/** Glide state for tests and the forge (the shader runs at full rate while gliding). */
export const glideStats = stats;
export const glideActive = () => glide !== null;

const scrollEl = () => document.scrollingElement ?? document.documentElement;

function cancel() {
  if (!glide) return;
  glide = null;
  stats.cancelled++;
  prevY = window.scrollY;
}

function start(s: SectionSpan, dir: 1 | -1, now: number) {
  // up into the hero: back to the top of the page (its 0.7, scroll 0)
  const to = Math.max(0, Math.round(trackY(s.stops, dir > 0 || s.index === 0 ? CONTENT_END : ENTER_END)));
  glide = { from: window.scrollY, to, start: now, ms: AUTO_MS, kind: "content", dir, key: s.key };
  absorb = now - lastWheel < WHEEL_GAP_MS;
  snapPending = false;
  stats.started++;
  stats.lastKey = s.key;
  stats.lastDir = dir;
}

/** a crossing of a section's 0.2 (down) or 0.7 (up) between two frames, landing inside its content phase */
function crossing(a: number, b: number): { s: SectionSpan; dir: 1 | -1 } | null {
  const [hero, next] = timeline.spans;
  if (hero && next && hero.stops.y70 <= 0) {
    const top = next.stops.y20;
    // the hero has no long hold: the first move down from it glides straight into the next section's content,
    // and a move up from the next section's start glides back to the top
    if (b > a && a < top - 1 && b < next.stops.y70 - 1) return { s: next, dir: 1 };
    if (b < a && a <= top + 1 && b < top - 1 && b > 0) return { s: hero, dir: -1 };
  }
  for (const s of timeline.spans) {
    const y20 = s.stops.y20;
    const y70 = s.stops.y70;
    if (y70 <= 0) continue; // the hero starts at its 0.7
    if (b > a && a <= y20 + 1 && b > y20 + 1 && b < y70 - 1) return { s, dir: 1 };
    if (b < a && a >= y70 - 1 && b < y70 - 1 && b > y20 + 1) return { s, dir: -1 };
  }
  return null;
}

/** the next snap point in the direction of the last move, when y is inside a hold with snap points */
function snapTarget(y: number): { s: SectionSpan; to: number } | null {
  for (const s of timeline.spans) {
    const pts = s.snaps;
    // the whole hold: from its start the next point down is beat 1's centre; past the last point nothing
    if (pts.length === 0 || y < s.stops.y70 || y > s.stops.y90) continue;
    if (pts.some((p) => Math.abs(p - y) <= 1)) return null;
    const to = moveDir > 0 ? pts.find((p) => p > y) : [...pts].reverse().find((p) => p < y);
    return to === undefined ? null : { s, to: Math.round(to) };
  }
  return null;
}

function step(now: number): boolean {
  const y = window.scrollY;
  if (glide) {
    const t = Math.min(1, (now - glide.start) / glide.ms);
    const v = glide.from + (glide.to - glide.from) * AUTO_EASE(t);
    scrollEl().scrollTop = v;
    if (t >= 1) {
      scrollEl().scrollTop = glide.to;
      if (glide.kind === "content") stats.landed++;
      landedAt = now;
      glide = null;
    }
    prevY = window.scrollY;
    return true;
  }
  if (Number.isNaN(prevY)) prevY = y;
  if (y !== prevY) {
    const fresh = now - lastInput < INPUT_FRESH_MS && now > quietUntil && !dragging;
    const c = fresh ? crossing(prevY, y) : null;
    moveDir = y > prevY ? 1 : -1;
    movedAt = now;
    snapPending = fresh;
    prevY = y;
    if (c) {
      start(c.s, c.dir, now);
      return step(now);
    }
    return true;
  }
  if (snapPending) {
    if (dragging || now - movedAt < SNAP_IDLE_MS) return true;
    snapPending = false;
    const t = snapTarget(y);
    if (t) {
      glide = { from: y, to: t.to, start: now, ms: SNAP_MS, kind: "snap", dir: moveDir, key: t.s.key };
      stats.snaps++;
      return step(now);
    }
  }
  return false;
}

const SCROLL_KEYS = new Set(["ArrowDown", "ArrowUp", "PageDown", "PageUp", " ", "Spacebar", "Home", "End"]);

/** Live page with tracks only (main.ts). */
export function initGlide(): () => void {
  const onWheel = (e: WheelEvent) => {
    const now = performance.now();
    const gap = now - lastWheel;
    lastWheel = now;
    lastInput = now;
    if (!glide) {
      if (absorb && gap < WHEEL_GAP_MS && now - landedAt < ABSORB_AFTER_MS && e.deltaY !== 0) {
        // the tail of the stream that started the glide that just landed: eat it, so the landing stays put
        e.preventDefault();
        return;
      }
      absorb = false;
      return;
    }
    const dir = Math.sign(e.deltaY);
    if (dir !== 0 && dir !== glide.dir) {
      absorb = false;
      cancel();
      return;
    }
    if (absorb && gap < WHEEL_GAP_MS) {
      e.preventDefault();
      return;
    }
    // a new gesture
    absorb = false;
    cancel();
  };
  const onTouch = () => {
    lastInput = performance.now();
    absorb = false;
    cancel();
  };
  const onKey = (e: KeyboardEvent) => {
    absorb = false;
    cancel();
    if (SCROLL_KEYS.has(e.key) && !e.altKey && !e.metaKey && !e.ctrlKey) lastInput = performance.now();
  };
  const onFocus = () => {
    quietUntil = performance.now() + FOCUS_QUIET_MS;
  };
  const onDown = (e: PointerEvent) => {
    absorb = false;
    cancel();
    // a press on the root element is the scrollbar
    if (e.target === document.documentElement) dragging = true;
  };
  const onUp = () => {
    dragging = false;
  };
  const onResize = () => cancel();
  window.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("touchstart", onTouch, { passive: true });
  window.addEventListener("touchmove", onTouch, { passive: true });
  window.addEventListener("keydown", onKey);
  window.addEventListener("focusin", onFocus);
  window.addEventListener("pointerdown", onDown, { passive: true });
  window.addEventListener("pointerup", onUp, { passive: true });
  window.addEventListener("resize", onResize);
  const off = onBeforeFrame(step);
  return () => {
    off();
    window.removeEventListener("wheel", onWheel);
    window.removeEventListener("touchstart", onTouch);
    window.removeEventListener("touchmove", onTouch);
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("focusin", onFocus);
    window.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("resize", onResize);
  };
}

const RESTORE_KEY = "coderefinery:track";

/**
 * Scroll restoration (tracks only): the browser's own restore is off; the reader's section + P is kept in
 * sessionStorage and restored at load, moved out of a content phase to its nearest boundary (0.2 or 0.7), with no
 * glide. Call after the first layout.
 */
export function restorePosition(): () => void {
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  let saved: { key: string; p: number } | null = null;
  try {
    saved = JSON.parse(sessionStorage.getItem(RESTORE_KEY) ?? "null");
  } catch {
    saved = null;
  }
  const s = saved && timeline.span(saved.key);
  if (s && saved) {
    let p = saved.p;
    if (p > ENTER_END && p < CONTENT_END) p = p - ENTER_END < CONTENT_END - p ? ENTER_END : CONTENT_END;
    const y = Math.max(0, Math.round(trackY(s.stops, p)));
    window.scrollTo({ top: y, behavior: "instant" });
    prevY = window.scrollY;
    requestFrame();
  }
  const save = () => {
    const a = anchorOf(window.scrollY);
    if (a) sessionStorage.setItem(RESTORE_KEY, JSON.stringify(a));
  };
  window.addEventListener("pagehide", save);
  return () => window.removeEventListener("pagehide", save);
}
