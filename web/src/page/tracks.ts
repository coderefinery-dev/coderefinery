import { cubicBezier } from "../motion/ease";

/**
 * The two tracks of the live page, every constant in one place (web/README.md "Two tracks").
 *
 * TRACK 2 · CONTENT. Every section is a full-viewport stage pinned over its own runway. Its progress P runs 0 -> 1
 * over the runway, piecewise linear in scroll:
 *
 *   0 ── ENTER ── 0.2 ── CONTENT ── 0.7 ── HOLD ── 0.9 ── LEAVE ── 1
 *
 * - ENTER (0 -> 0.2): the stage slides in, its top travelling from the viewport bottom to the top: one viewport of
 *   scroll. That distance is 20 % of the span, so the span is SPAN_MULT (5) viewports; the main items (the headline)
 *   start to show (MAIN_FROM -> 0.2).
 * - CONTENT (0.2 -> 0.7): crossing 0.2 going down auto-scrolls to 0.7 (AUTO_MS, AUTO_EASE); the reveal stagger is mapped
 *   onto this phase, so the items come in during the glide, driven by the scroll position. At 0.7 everything is in.
 * - HOLD (0.7 -> 0.9): nothing moves. A section may make it longer (SectionDef.hold.length: the walkthrough) and
 *   scrub its own story across it.
 * - LEAVE (0.9 -> 1): the content fades out and rises LEAVE_RISE px while the next section slides in over it: the next
 *   section's 0 is this one's 0.9.
 * Going up mirrors it: crossing 0.7 upward auto-scrolls back to 0.2. The hero starts at 0.7 (its scroll 0) and has no
 * hold: the first move down glides straight to the next section's 0.7. The last section ends at its 0.9.
 *
 * TRACK 1 · SHADER (src/page/forge/states.ts). Always animated (u_time runs while the tab is visible: IDLE_FPS when
 * nothing moves, full rate while scrolling / gliding / settling). Each section has a rest pose (u_scale 0.72); the
 * hand-over between two sections (the leaving one's 0.9 -> 1 plus the next one's 0 -> 0.2, one viewport of scroll)
 * is scrubbed by the scroll: the pose blends from one rest to the next and the forge ERUPTS, u_scale 0.72 -> the peak
 * (poses.json transition: 1.7 major, 1.2 minor) -> 0.72, ease-in-out, peak at the leaving section's 1, heat to 1 and
 * spread to 1.4, the heat centre gliding between the clean areas. What is drawn follows the scrubbed value with a
 * time constant of SETTLE_MS / 3, so it settles about SETTLE_MS after the scroll stops. Inside the walkthrough the
 * beats switch on a clock at rest scale (BEAT_MS, BEAT_FORM_MS), never erupting.
 */

/** phase boundaries of P */
export const ENTER_END = 0.2;
export const CONTENT_END = 0.7;
export const HOLD_END = 0.9;
/** the span is SPAN_MULT x the enter distance (one viewport height), so the enter phase is 1 / SPAN_MULT of it */
export const SPAN_MULT = 5;

/** main items (the first item(s) of the section, or [data-main]) show from this P to ENTER_END */
export const MAIN_FROM = 0.06;
/** each content item takes this share of the content phase; the starts spread over the rest (order kept) */
export const ITEM_SHARE = 0.3;
/** the content rises this much (design px) while it fades out in the leave phase */
export const LEAVE_RISE = 24;

/** auto-scroll ("glide") across the content phase */
export const AUTO_MS = 1000;
export const AUTO_EASE = cubicBezier(0.65, 0, 0.35, 1); // ease-in-out
/** a crossing only starts a glide when the reader moved the page (wheel / touch / scroll key) this recently */
export const INPUT_FRESH_MS = 600;
/** wheel events closer than this belong to one gesture (a fling's momentum): the glide absorbs the stream that
 *  started it; a wheel after a longer gap (a new gesture) or in the other direction cancels the glide */
export const WHEEL_GAP_MS = 200;
/** after a landing, the tail of that stream is still absorbed for at most this long (then the wheel scrolls again,
 *  so a reader who keeps rolling is never held at the landing) */
export const ABSORB_AFTER_MS = 500;
/**
 * Beat snap (a hold with snap points: the walkthrough). CSS proximity snapping traps small wheel steps between points 0.8 vh
 * apart (every notch snaps back), so the page snaps itself: when the reader's scroll inside the snap range settles
 * (no scroll for SNAP_IDLE_MS), it glides (SNAP_MS) to the next snap point in the direction of the last move. Never
 * back to where they came from, so every gesture moves one beat and nothing traps.
 */
export const SNAP_IDLE_MS = 150;
export const SNAP_MS = 450;
/** after a focus move, scrolling never starts a glide for this long */
export const FOCUS_QUIET_MS = 500;

/** the forge settles this long after the scroll stops (follower time constant SETTLE_MS / 3: 95 % at SETTLE_MS) */
export const SETTLE_MS = 900;
/** walkthrough beats: the pose switches on a clock (ease-in-out); a beat that forms the block takes BEAT_FORM_MS */
export const BEAT_MS = 400;
export const BEAT_FORM_MS = 900;
/** spin added per section boundary on top of each pose's own spin (the block turns forward along the page, backwards
 *  only on the way back), and per walkthrough beat; the close rounds up to the hero's framing plus at least one turn */
export const SPIN_ARRIVE = 120;
export const SPIN_BEAT = 25;
/** frame rate of the shader when nothing else moves (it never stops while the tab is visible) */
export const IDLE_FPS = 30;
/** the narrow page (phones, tablets): the shader never draws faster than this, scrolling or not */
export const NARROW_FPS = 30;
/** after the last scroll the page counts as moving for this long (full frame rate) */
export const ACTIVE_LINGER_MS = 250;

export type Phase = "before" | "enter" | "content" | "hold" | "leave" | "after";

/** Scroll positions (page px, scrollY) of a section's phase boundaries. */
export interface TrackStops {
  /** P = 0, 0.2, 0.7, 0.9, 1 */
  y0: number;
  y20: number;
  y70: number;
  y90: number;
  y100: number;
}

/** P (0..1, clamped) at scroll position y: piecewise linear between the stops. */
export function trackP(t: TrackStops, y: number): number {
  if (y <= t.y0) return 0;
  if (y < t.y20) return (ENTER_END * (y - t.y0)) / (t.y20 - t.y0);
  if (y < t.y70) return ENTER_END + ((CONTENT_END - ENTER_END) * (y - t.y20)) / (t.y70 - t.y20);
  if (y < t.y90) return CONTENT_END + ((HOLD_END - CONTENT_END) * (y - t.y70)) / Math.max(1e-6, t.y90 - t.y70);
  if (y < t.y100) return HOLD_END + ((1 - HOLD_END) * (y - t.y90)) / Math.max(1e-6, t.y100 - t.y90);
  return 1;
}

/** Scroll position for P (inverse of trackP). */
export function trackY(t: TrackStops, p: number): number {
  const seg = (a: number, b: number, pa: number, pb: number) => a + ((b - a) * (p - pa)) / (pb - pa);
  if (p <= 0) return t.y0;
  if (p <= ENTER_END) return seg(t.y0, t.y20, 0, ENTER_END);
  if (p <= CONTENT_END) return seg(t.y20, t.y70, ENTER_END, CONTENT_END);
  if (p <= HOLD_END) return seg(t.y70, t.y90, CONTENT_END, HOLD_END);
  if (p < 1) return seg(t.y90, t.y100, HOLD_END, 1);
  return t.y100;
}

export function phaseOf(p: number): Phase {
  if (p <= 0) return "before";
  if (p < ENTER_END) return "enter";
  if (p < CONTENT_END) return "content";
  if (p < HOLD_END) return "hold";
  if (p < 1) return "leave";
  return "after";
}

/** Hold progress 0..1 of a section at P. */
export const holdOf = (p: number) => Math.min(1, Math.max(0, (p - CONTENT_END) / (HOLD_END - CONTENT_END)));
/** Content progress 0..1 (the reveal stagger runs on it). */
export const contentOf = (p: number) => Math.min(1, Math.max(0, (p - ENTER_END) / (CONTENT_END - ENTER_END)));
