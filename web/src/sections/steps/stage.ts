import type { StepTabsApi } from "../../components/step-tabs";
import { clamp01, easeInOut, easeOutCubic, easeReveal } from "../../motion/ease";
import { lampOn } from "../../motion/lamp";
import { setStepPose } from "../../page/forge";
import { onFrame, requestFrame, type Frame } from "../../page/loop";
import { progressOf, timeline, type SectionSpan } from "../../page/timeline";
import { CONTENT_END, contentOf, holdOf } from "../../page/tracks";
import type { StepBody } from "./body";

/**
 * The steps stage (spec f0wSd), live page only, on the section's track (src/page/tracks.ts).
 *
 * - Content phase (P 0.2 -> 0.7): the title, note and tab rail reveal in its first BODY_FROM (reveal.ts, data-span);
 *   then step 01's body comes in scrubbed by the scroll (lead -> quote -> rows, then its lamps at 0.7), while the
 *   tab beam draws from the left edge to the end of tab 01.
 * - Hold (P 0.7 -> 0.9, h 0..1): the active step k from h, with hysteresis: k changes only once the scroll is 4 % of a
 *   step past a boundary. The tab beam is scrubbed by h: it rests on tab k around the step's centre and slides to the
 *   next tab across the boundary (the right edge leads, the left edge follows, so it stretches a little; eased).
 * - The body swaps on a short clock whenever k changes in the hold: the outgoing body fades out (-8 px, 180 ms); then
 *   the incoming body's items reveal (lead -> quote -> rows, 40 ms stagger, 300 ms each; step 05: the stamp draws,
 *   then its content), then the lamps switch on in row order (STOP last). Interruptible and reversible; bodies never
 *   overlap.
 * - setStepPose(k) on every change (the forge re-melts / re-forges). Keyboard switches are instant (no animation).
 */
export const HYSTERESIS = 0.04;
/** share of the content phase used by the title / note / tabs; step 01's body takes the rest */
export const BODY_FROM = 0.45;
/** each body item's share of the body's scrub */
const SCRUB_SHARE = 0.4;
const OUT_MS = 180;
const ITEM_MS = 300;
const STAGGER_MS = 40;
const STAMP_MS = 520;
const LAMP_DELAY_MS = 60;
const LAMP_STAGGER_MS = 90;

interface Live extends StepBody {
  k: number;
  visible: boolean;
  out: number;
  outFrom: number;
  outStart: number | null;
  inStart: number | null;
  /** item i starts at offsets[i] ms, takes durations[i] */
  offsets: number[];
  durations: number[];
  lampAt: number[];
  written: string[];
  lit: boolean[];
}

/** Active step for hold progress p (0..1), given the current one: a boundary counts once passed by HYSTERESIS. */
export function activeStep(p: number, current: number, n = 5): number {
  const x = p * n;
  const raw = Math.min(n, Math.max(1, Math.floor(x) + 1));
  if (current < 1) return raw;
  if (raw > current) {
    // crossed the boundary into `raw` by more than the margin? otherwise stop at the step before it
    return x >= raw - 1 + HYSTERESIS ? raw : Math.max(current, raw - 1);
  }
  if (raw < current) return x <= raw - HYSTERESIS ? raw : Math.min(current, raw + 1);
  return current;
}

/** Beam [from, to] in tab widths for hold progress p: rests on a tab around its step's centre, slides across boundaries. */
export function beamAt(p: number, n = 5): [number, number] {
  const u = Math.min(n - 1, Math.max(0, p * n - 0.5));
  const i = Math.min(n - 1, Math.floor(u));
  const t = clamp01((u - i - 0.2) / 0.6);
  const right = i + 1 + easeInOut(clamp01(t / 0.7));
  const left = i + easeInOut(clamp01((t - 0.3) / 0.7));
  return [left, Math.min(n, right)];
}

export function runStage(o: { key: string; section: HTMLElement; rail: HTMLElement; stage: HTMLElement; tabs: StepTabsApi; bodies: StepBody[] }): {
  dispose(): void;
  select(k: number, how: "click" | "key"): void;
} {
  const bodies: Live[] = o.bodies.map((b, i) => {
    const offsets: number[] = [];
    const durations: number[] = [];
    let t = 0;
    b.items.forEach((it, j) => {
      if (it === b.stamp) {
        offsets.push(t);
        durations.push(STAMP_MS);
        t += STAMP_MS * 0.85;
      } else {
        offsets.push(j === 0 ? 0 : Math.max(t, (offsets[j - 1] ?? 0) + STAGGER_MS));
        durations.push(ITEM_MS);
        t = offsets[j]! + STAGGER_MS;
      }
    });
    const end = Math.max(...offsets.map((x, j) => x + durations[j]!));
    const lampAt = b.lamps.map((_, j) => end + LAMP_DELAY_MS + j * LAMP_STAGGER_MS);
    for (const l of b.lamps) l.dataset.lampWait = "";
    return { ...b, k: i + 1, visible: false, out: 0, outFrom: 0, outStart: null, inStart: null, offsets, durations, lampAt, written: b.items.map(() => ""), lit: b.lamps.map(() => false) };
  });

  let k = 0;
  let pending = 0;
  let first = true;
  let instantNext = false;
  let mode: "entry" | "hold" | null = null;

  const setItem = (b: Live, j: number, v: number) => {
    const s = v >= 1 ? "1" : v.toFixed(4);
    if (b.written[j] === s) return;
    b.written[j] = s;
    b.items[j]!.style.setProperty("--p", s);
  };
  const setLamp = (b: Live, j: number, on: boolean) => {
    if (b.lit[j] === on) return;
    b.lit[j] = on;
    lampOn(b.lamps[j]!, on);
  };
  const setOut = (b: Live, v: number) => {
    b.out = v;
    b.el.style.setProperty("--out", v <= 0 ? "0" : v.toFixed(4));
  };
  const setVisible = (b: Live, on: boolean) => {
    b.visible = on;
    b.el.toggleAttribute("data-hidden", !on);
    b.el.inert = !on;
  };
  const showFull = (b: Live) => {
    setVisible(b, true);
    setOut(b, 0);
    b.outStart = null;
    b.inStart = null;
    b.items.forEach((_, j) => setItem(b, j, 1));
    b.lamps.forEach((_, j) => setLamp(b, j, true));
  };
  const hide = (b: Live) => {
    setVisible(b, false);
    setOut(b, 0);
    b.outStart = null;
    b.inStart = null;
    b.items.forEach((_, j) => setItem(b, j, 0));
    b.lamps.forEach((_, j) => setLamp(b, j, false));
  };
  bodies.forEach(hide);

  const change = (next: number, now: number, instant: boolean) => {
    k = next;
    o.tabs.setActive(Math.max(1, k));
    setStepPose(Math.max(1, k));
    o.section.dataset.active = String(k);
    if (instant) {
      pending = 0;
      for (const b of bodies) if (b.k === k) showFull(b);
      else hide(b);
      return;
    }
    for (const b of bodies) {
      if (!b.visible || b.outStart !== null) continue;
      b.outStart = now;
      b.outFrom = b.out;
      b.inStart = null;
      b.lamps.forEach((_, j) => setLamp(b, j, false));
    }
    pending = k;
  };

  const tick = (now: number): boolean => {
    let moving = false;
    let fading = false;
    for (const b of bodies) {
      if (b.outStart === null) continue;
      const t = (now - b.outStart) / OUT_MS;
      setOut(b, b.outFrom + (1 - b.outFrom) * easeOutCubic(t));
      if (t >= 1) hide(b);
      else fading = true;
    }
    if (pending && !fading) {
      const b = bodies[pending - 1]!;
      pending = 0;
      setVisible(b, true);
      setOut(b, 0);
      b.items.forEach((_, j) => setItem(b, j, 0));
      b.lamps.forEach((_, j) => setLamp(b, j, false));
      b.inStart = now;
    }
    for (const b of bodies) {
      if (b.inStart === null || b.outStart !== null) continue;
      const t = now - b.inStart;
      b.items.forEach((_, j) => {
        const x = clamp01((t - b.offsets[j]!) / b.durations[j]!);
        setItem(b, j, b.items[j] === b.stamp ? x : easeReveal(x));
      });
      b.lamps.forEach((_, j) => setLamp(b, j, t >= b.lampAt[j]!));
      if (t >= (b.lampAt[b.lampAt.length - 1] ?? 0) && b.items.every((_, j) => b.written[j] === "1")) b.inStart = null;
      else moving = true;
    }
    if (fading || pending) moving = true;
    o.tabs.setGlow(k === 5 && bodies[4]!.lit.length > 0 && bodies[4]!.lit[bodies[4]!.lit.length - 1]!);
    return moving;
  };

  const span = (f: Frame): SectionSpan | undefined => f.spans.find((s) => s.key === o.key);

  /** content phase: step 01's body scrubbed by e (0..1); everything else hidden */
  const scrub = (e: number) => {
    const b1 = bodies[0]!;
    if (mode !== "entry") {
      mode = "entry";
      pending = 0;
      for (const b of bodies) if (b !== b1) hide(b);
      b1.outStart = null;
      b1.inStart = null;
    }
    setVisible(b1, e > 0);
    setOut(b1, 0);
    const n = b1.items.length;
    b1.items.forEach((it, j) => {
      const start = n > 1 ? (j / (n - 1)) * (1 - SCRUB_SHARE) : 0;
      const x = clamp01((e - start) / SCRUB_SHARE);
      setItem(b1, j, it === b1.stamp ? x : easeReveal(x));
    });
    b1.lamps.forEach((_, j) => setLamp(b1, j, e >= 1));
    const kk = e > 0 ? 1 : 0;
    if (kk !== k || first) {
      k = kk;
      o.tabs.setActive(1);
      setStepPose(1);
      o.section.dataset.active = String(k);
    }
  };

  const offFrame = onFrame((f) => {
    const s = span(f);
    if (!s) return false;
    const p = progressOf(s, f.y);
    if (p < CONTENT_END) {
      const u = contentOf(p);
      scrub(clamp01((u - BODY_FROM) / (1 - BODY_FROM)));
      // the beam draws to the end of tab 01 with the tab rail's reveal
      o.tabs.setBeam(0, easeReveal(clamp01((u - 0.5 * BODY_FROM) / (0.5 * BODY_FROM))));
      first = false;
      instantNext = false;
      return tick(f.now);
    }
    const h = holdOf(p);
    if (mode !== "hold") {
      // into the hold: step 01 is whole (the scrub ended there, or the reader jumped in)
      if (mode === "entry" && k === 1) showFull(bodies[0]!);
      mode = "hold";
    }
    const next = activeStep(h, k);
    if (next !== k || first) change(next, f.now, first || instantNext || k === 0);
    first = false;
    instantNext = false;
    const [l, r] = beamAt(h);
    o.tabs.setBeam(l, r);
    return tick(f.now);
  });

  // tabs: click / Enter scroll smoothly to the step's centre; arrow keys switch instantly
  const select = (target: number, how: "click" | "key") => {
    const s = timeline.span(o.key);
    if (!s || s.hold <= 0) return;
    const y = s.stops.y70 + ((2 * target - 1) / 10) * s.hold;
    if (how === "key") {
      instantNext = true;
      window.scrollTo({ top: y, behavior: "instant" });
    } else window.scrollTo({ top: y, behavior: "smooth" });
    requestFrame();
  };

  return {
    dispose() {
      offFrame();
    },
    select,
  };
}
