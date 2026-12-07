import { easeInOut } from "../../motion/ease";
import { isSettled } from "../../motion/settled";
import { glideActive } from "../glide";
import { onFrame, requestFrame, type Frame } from "../loop";
import { progressOf, timeline, type SectionSpan } from "../timeline";
import {
  ACTIVE_LINGER_MS,
  ARRIVE_MS,
  CONTENT_END,
  FLARE_HOLD_MS,
  FLARE_REST,
  FORM_MS,
  IDLE_FPS,
  NARROW_FPS,
  READ_MS,
  SPIN_ARRIVE,
  SPIN_READ,
  SPIN_STEP,
  STEP_FORM_MS,
  STEP_MS,
} from "../tracks";
import { createForgeCanvas, type ForgeCanvas } from "./canvas";
import { applyLife, breath, breathWeight, CANVAS_FADE_MS, GATE, glintLevel, moodOf, READ_GLINT, type Glint } from "./life";
import { heroForm, mix, narrowPose, sectionPoses, stepPose, type Uniforms } from "./poses";
import { createResolution } from "./resolution";

/**
 * The forge, track 1 (spec us68S, model in src/page/tracks.ts): one block of metal behind the whole page, always
 * animated, moving between STATES at the scroll points.
 *
 * - State per scroll position: the section whose runway has started last (its P >= 0) picks it: `<key>.arrive`
 *   before its 0.7, `<key>.read` from its 0.7. The hero: `hero.form` at load (u_form 0 -> the floating blobs over
 *   FORM_MS on its own clock: lake -> blobs; the hero never forms the block), then `hero.read`. Steps: `steps.0k` from setStepPose(k), and
 *   `steps.05.rest` FLARE_HOLD_MS after 05 has arrived (the glow flare rests at 1.0). Release: the bookend.
 * - A state change starts a clocked transition (ease-in-out) from wherever the uniforms are: ARRIVE_MS into another
 *   section, READ_MS from arrive to read, STEP_MS between steps. Interruptible (a new target retargets).
 * - Spin: every state carries an absolute spin, accumulated along the page (+SPIN_ARRIVE per section, +SPIN_READ per
 *   read, +SPIN_STEP per step); release rounds up to the hero's spin plus whole turns. So the block turns forward with
 *   every state and backwards only on the way back.
 * - Time: u_time runs while the tab is visible: every frame while something moves (scroll, a glide, a transition),
 *   IDLE_FPS otherwise; no frames in a hidden tab.
 * - Text Shade never drops below MIN_SHADE; Auto Spin 0.
 * - Life (life.ts) on top of the value: breathing while idle, a light sweep through every transition, a glint when a
 *   read pose lands, a soften-and-re-form between sections. A transition starts from the uniforms on screen.
 */
const MIN_SHADE = 0.5;

interface State {
  key: string;
  section: string;
  pose: Uniforms;
}

// ---- steps API, callable before the forge exists
let stepK = 1;

/** Steps: the active step (1..5) picks the forge state steps.0k (STEP_MS; safe to call when the forge is off). */
export function setStepPose(k: number): void {
  const kk = Math.min(5, Math.max(1, Math.round(k)));
  if (kk === stepK) return;
  stepK = kk;
  requestFrame();
}

/** the uniforms snapshotted in forgeStats.u (the ones life.ts moves, plus the shape) */
const SNAPSHOT = ["u_spin", "u_tilt", "u_blockX", "u_blockY", "u_blockW", "u_blockH", "u_lightAz", "u_lightEl", "u_lightInt", "u_form", "u_dam", "u_damTwist", "u_heat", "u_glow", "u_speed", "u_spread"] as const;

/**
 * Forge statistics (tests, perf checks): `state` is the current target state key, `scale` the render scale.
 * `moving` a transition runs, `breath` the breathing weight 0..1 and `offsets` its current offsets, `u` the last
 * computed uniforms (SNAPSHOT), `transition` a log of the current transition (frames seen, lowest u_form, highest
 * breathing weight while it ran, highest u_damTwist).
 */
export const forgeStats = {
  draws: 0,
  running: false,
  /** the narrow page's light mode (initForge opts.narrow) */
  narrow: false,
  width: 0,
  height: 0,
  state: "",
  scale: 0,
  cost: 0,
  moving: false,
  breath: 0,
  offsets: { spin: 0, tilt: 0, y: 0, az: 0 },
  u: {} as Record<string, number>,
  transition: { key: "", from: "", frames: 0, minForm: 1, maxBreath: 0, maxTwist: 0 },
};

/** Every state of the page in order, with its pose (absolute spin, shade floor, no auto spin; narrow: liquid, low). */
function buildStates(spans: readonly SectionSpan[], narrow: boolean): Map<string, State> {
  const out = new Map<string, State>();
  const stepsAt = spans.findIndex((s) => s.key === "steps");
  const fin = (u: Uniforms, spin: number): Uniforms => {
    const v = { ...u, u_spin: spin, u_shade: Math.max(MIN_SHADE, u.u_shade as number), u_autoSpin: 0 };
    return narrow ? narrowPose(v) : v;
  };
  const heroEnd = sectionPoses("hero", false).read;
  const heroSpin = heroEnd.u_spin as number;
  let spin = heroSpin;
  for (const s of spans) {
    const add = (key: string, pose: Uniforms) => out.set(key, { key, section: s.key, pose: fin(pose, spin) });
    if (s.key === "hero") {
      add("hero.form", heroEnd);
      add("hero.read", heroEnd);
      continue;
    }
    if (s.key === "steps") {
      for (let k = 1; k <= 5; k++) {
        spin += k === 1 ? SPIN_ARRIVE : SPIN_STEP;
        add(`steps.0${k}`, stepPose(k));
      }
      add("steps.05.rest", { ...stepPose(5), u_glow: FLARE_REST });
      continue;
    }
    const ps = sectionPoses(s.key, stepsAt >= 0 && s.index > stepsAt);
    if (s.key === "release") {
      spin = heroSpin + 360 * Math.ceil((spin + SPIN_ARRIVE - heroSpin) / 360);
      add("release.arrive", ps.arrive);
      add("release.read", ps.read);
      continue;
    }
    spin += SPIN_ARRIVE;
    add(`${s.key}.arrive`, ps.arrive);
    spin += SPIN_READ;
    add(`${s.key}.read`, ps.read);
  }
  return out;
}

/**
 * Start the forge (live page only). Returns null (and creates nothing) when settled, reduced motion or without
 * WebGL: the page then runs settled (main.ts). While it runs, <html data-forge> makes the grounds transparent.
 * `?forge=0` also skips it (tracks without the canvas): behaviour tests that are not about the forge use it, because
 * the software WebGL renderer in headless Chromium is slow enough to make their timing flaky.
 *
 * `narrow` (the narrow page, src/page/mode.ts): a lighter background. The render scale is capped (resolution.ts
 * NARROW_MAX_SCALE), every draw waits for NARROW_FPS (scrolling or not), the poses are liquid only and sit low
 * (poses.ts narrowPose), and the canvas is as tall as the largest viewport (100lvh: a mobile toolbar that comes and
 * goes never resizes the buffer).
 */
export function initForge(opts: { narrow?: boolean } = {}): { dispose(): void } | null {
  const narrow = !!opts.narrow;
  if (isSettled()) return null;
  if (new URLSearchParams(location.search).get("forge") === "0") return null;
  const html = document.documentElement;
  let canvas: ForgeCanvas | null = null;
  const dispose = () => {
    offFrame();
    offLayout();
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("pointermove", onPointer);
    canvas?.dispose();
    canvas = null;
    delete html.dataset.forge;
    forgeStats.running = false;
  };
  canvas = createForgeCanvas(() => dispose());
  if (!canvas) return null;
  canvas.el.style.opacity = "0";
  document.body.prepend(canvas.el);
  const res = createResolution(undefined, narrow);
  const size = () => {
    // narrow: the canvas's own CSS box (100lvh tall), so a toolbar that comes and goes keeps the buffer
    canvas?.resize(timeline.fit.vw, narrow ? canvas.el.getBoundingClientRect().height || timeline.fit.vh : timeline.fit.vh, res.k);
    forgeStats.width = canvas?.width ?? 0;
    forgeStats.height = canvas?.height ?? 0;
    forgeStats.scale = res.k;
  };
  size();

  let states = new Map<string, State>();
  let built: readonly SectionSpan[] = [];
  let formDone = false;
  let flareAt = 0;
  // the transition: from -> to over ms (or the hero's form path)
  let cur: State | null = null;
  let from: Uniforms = heroForm(0);
  let to: Uniforms = heroForm(1);
  let start = 0;
  let ms = 1;
  let path: ((t: number) => Uniforms) | null = null;
  // life.ts: the running transition sweeps the light / re-forms the block; a read pose glints when it lands
  let sweep = false;
  let reform = false;
  let glint: Glint | null = null;
  let glintAt = -Infinity;
  let time = 0;
  let lastDraw = 0;
  let lastBusy = -Infinity;
  let mouse: { x: number; y: number } | null = null;
  let force = true;

  const valueAt = (now: number): { u: Uniforms; moving: boolean; t: number } => {
    const t = Math.min(1, Math.max(0, (now - start) / ms));
    return { u: path ? path(t) : mix(from, to, easeInOut(t)), moving: t < 1, t };
  };

  /**
   * the uniforms on screen at `now`: the state machine's value + life (breathing, moods, sweep, re-form) and, unless
   * `withGlint` is false, the glint (a transition starts from the value without it: the glint runs on its own clock)
   */
  const liveAt = (now: number, withGlint = true): { u: Uniforms; moving: boolean; w: number; b: ReturnType<typeof breath> } => {
    const v = valueAt(now);
    const w = v.moving ? 0 : breathWeight(now - (start + ms));
    const b = breath(now / 1000, w);
    const u = applyLife(v.u, {
      t: v.t,
      sweep,
      reform,
      targetForm: (path ? 0 : to.u_form) as number,
      s: now / 1000,
      w,
      breath: b,
      mood: moodOf(cur?.section ?? "hero"),
      glint: withGlint ? glint : null,
      glintLevel: glint ? glintLevel(glint, now - glintAt) : 0,
    });
    return { u, moving: v.moving, w, b };
  };

  const targetOf = (f: Frame): string => {
    let s: SectionSpan | undefined;
    for (const x of f.spans) if (f.y >= x.stops.y0) s = x;
    if (!s || s.key === "hero") return formDone ? "hero.read" : "hero.form";
    if (s.key === "steps") return stepK === 5 && flareAt && f.now - flareAt >= FLARE_HOLD_MS ? "steps.05.rest" : `steps.0${stepK}`;
    return `${s.key}.${progressOf(s, f.y) >= CONTENT_END ? "read" : "arrive"}`;
  };

  const go = (next: State, now: number) => {
    const prev = cur;
    const { u } = liveAt(now, false);
    cur = next;
    forgeStats.state = next.key;
    forgeStats.transition = { key: next.key, from: prev?.key ?? "", frames: 0, minForm: 1, maxBreath: 0, maxTwist: 0 };
    sweep = false;
    reform = false;
    if (next.key === "hero.form") {
      path = (t) => {
        const u = heroForm(easeInOut(t));
        const v = { ...u, u_shade: Math.max(MIN_SHADE, u.u_shade as number), u_autoSpin: 0 };
        return narrow ? narrowPose(v) : v;
      };
      start = now;
      ms = FORM_MS;
      return;
    }
    if (prev?.key === "hero.form") formDone = true;
    path = null;
    from = prev ? u : next.pose;
    to = next.pose;
    start = now;
    ms = !prev
      ? 1
      : prev.key === "hero.form" && next.key === "hero.read"
        ? 1
        : prev.section !== next.section
          ? ARRIVE_MS
          : next.key.startsWith("steps.")
            ? Math.abs((next.pose.u_form as number) - (u.u_form as number)) > 0.3
              ? STEP_FORM_MS
              : STEP_MS
            : READ_MS;
    if (next.key === "steps.05") flareAt = 0;
    if (prev && ms > 1) {
      sweep = true;
      reform = prev.section !== next.section;
    }
    // a read pose glints when it lands (also right after the hero's pour); the gate (steps 05) shines more
    if (prev && (next.key.endsWith(".read") || next.key === "steps.05")) {
      glint = next.key === "steps.05" ? GATE : READ_GLINT;
      glintAt = start + ms;
    }
  };

  const frame = (f: Frame): boolean => {
    if (!canvas || document.hidden) return false;
    if (f.spans.length === 0) return true;
    if (built !== f.spans) {
      // the poses depend on the section order only; rebuild after a layout (same keys)
      built = f.spans;
      states = buildStates(f.spans, narrow);
      if (cur) cur = states.get(cur.key) ?? cur;
    }
    // the hero's form ends on its own clock
    if (cur?.key === "hero.form" && f.now - start >= FORM_MS) formDone = true;
    // the flare starts when 05 has arrived (and is forgotten when the reader leaves 05)
    if (stepK !== 5) flareAt = 0;
    if (cur?.key === "steps.05" && !flareAt && f.now - start >= ms) flareAt = f.now;
    const key = targetOf(f);
    if (!cur || cur.key !== key) {
      const next = states.get(key);
      // first frame away from the top (a restored position): start in place, no transition from the lake
      if (next) {
        if (!cur && key !== "hero.form") {
          cur = next;
          formDone = true;
          path = null;
          from = to = next.pose;
          start = f.now;
          ms = 1;
          forgeStats.state = key;
        } else go(next, f.now);
      }
    }
    const v = liveAt(f.now);
    forgeStats.moving = v.moving;
    forgeStats.breath = v.w;
    forgeStats.offsets = v.b;
    for (const k of SNAPSHOT) forgeStats.u[k] = v.u[k] as number;
    if (v.moving) {
      const tr = forgeStats.transition;
      tr.frames++;
      tr.minForm = Math.min(tr.minForm, v.u.u_form as number);
      tr.maxBreath = Math.max(tr.maxBreath, v.w);
      tr.maxTwist = Math.max(tr.maxTwist, v.u.u_damTwist as number);
    }
    const busy = f.busy || glideActive() || v.moving;
    if (busy) lastBusy = f.now;
    const active = f.now - lastBusy < ACTIVE_LINGER_MS;
    const due = force || (active && !narrow) || f.now - lastDraw >= 1000 / (narrow ? NARROW_FPS : IDLE_FPS) - 4;
    if (due) {
      time += lastDraw ? Math.min(0.1, (f.now - lastDraw) / 1000) : 0;
      lastDraw = f.now;
      force = false;
      if (res.probe()) {
        // drain the queue first (earlier frames' work), then time this frame's draw alone
        canvas.finish();
        const t0 = performance.now();
        canvas.draw(v.u, time, mouse);
        canvas.finish();
        if (res.report(performance.now() - t0)) {
          size();
          canvas.draw(v.u, time, mouse);
        }
        forgeStats.cost = res.cost;
      } else canvas.draw(v.u, time, mouse);
      forgeStats.draws++;
      if (!("forge" in html.dataset)) {
        html.dataset.forge = "";
        // the background fades in on its first frame (life.ts CANVAS_FADE_MS)
        void canvas.el.offsetWidth;
        canvas.el.style.transition = `opacity ${CANVAS_FADE_MS}ms ease-out`;
        canvas.el.style.opacity = "1";
      }
    }
    return true;
  };

  const offFrame = onFrame(frame, { ambient: true });
  const offLayout = timeline.onLayout(() => {
    size();
    force = true;
  });
  const onVisible = () => {
    if (!document.hidden) {
      force = true;
      lastDraw = 0;
      requestFrame();
    }
  };
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== "touch") mouse = { x: e.clientX, y: e.clientY };
  };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("pointermove", onPointer, { passive: true });
  forgeStats.running = true;
  forgeStats.narrow = narrow;
  return { dispose };
}
