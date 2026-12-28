import { easeInOut } from "../../motion/ease";
import type { LampEventDetail } from "../../motion/lamp";
import { isSettled } from "../../motion/settled";
import { glideActive } from "../glide";
import { follow, onFrame, requestFrame, type Frame } from "../loop";
import { timeline, type SectionSpan } from "../timeline";
import { ACTIVE_LINGER_MS, BEAT_FORM_MS, BEAT_MS, IDLE_FPS, NARROW_FPS, SETTLE_MS, SPIN_ARRIVE, SPIN_BEAT } from "../tracks";
import { createForgeCanvas, type ForgeCanvas } from "./canvas";
import { applyLife, breath, BREATH_FADE_MS, BREATH_OUT_MS, CANVAS_FADE_MS, GATE, glintLevel, moodOf, READ_GLINT, type Glint } from "./life";
import { eruptionOf, MID, mix, narrowPose, restPoses, type Uniforms, type Vec3 } from "./poses";
import { createResolution } from "./resolution";

/**
 * The forge, track 1 (model and constants in src/page/tracks.ts): one block of metal behind the whole page, always
 * animated, scrubbed by the scroll.
 *
 * - Rest: the section whose runway has started last shows its rest pose (poses.json; the walkthrough: its active beat).
 * - Hand-over: inside the next section's enter phase (the leaving one's P 0.9 -> 1 plus the next one's 0 -> 0.2) the
 *   pose blends from the leaving rest to the next one (ease-in-out in the window's progress t) and the forge erupts:
 *   e(t) rises ease-in-out to 1 at t 0.5 (the leaving section's 1) and falls back; u_scale goes rest -> the peak
 *   (eruptionOf: 1.7 major, 1.2 minor) -> rest, u_heat -> its peak (1), u_spread -> its peak (1.4), and the heat
 *   centre follows a curve from the old clean area through MID to the new one. Going up mirrors it (a function of
 *   the scroll position). The narrow page blends the poses but never erupts (the copy covers the whole phone width).
 * - Walkthrough beats: setBeatPose(k) switches the beat on a clock (BEAT_MS; BEAT_FORM_MS when the block forms or
 *   melts), at rest scale: no eruption between beats.
 * - Settle: what is drawn follows that target with a time constant of SETTLE_MS / 3 (a wheel notch or a jump never
 *   snaps the metal; it settles about SETTLE_MS after the scroll stops).
 * - Spin: every rest carries an absolute spin, its pose's own plus SPIN_ARRIVE per section boundary (+SPIN_BEAT per
 *   beat); the close rounds up to the hero's framing plus at least one whole turn (the bookend's 360° turn). So the
 *   block turns forward along the page and backwards only on the way back.
 * - Time: u_time runs while the tab is visible: every frame while something moves (scroll, glide, settling, a beat
 *   switch), IDLE_FPS otherwise; no frames in a hidden tab. Text Shade never drops below MIN_SHADE; Auto Spin 0.
 * - Life (life.ts) on top: breathing while idle, moods for the liquid sections, a light sweep through every hand-over
 *   and beat switch, a glint when a rest lands (and the gate's FAIL lamp), a soften-and-re-form between solid poses.
 */
const MIN_SHADE = 0.5;
/** degrees-valued uniforms settle to within SETTLE_DEG, the rest to within SETTLE_EPS, then snap to the target */
const SETTLE_DEG = 0.05;
const SETTLE_EPS = 0.0008;
const DEG = new Set(["u_spin", "u_tilt", "u_lightAz", "u_lightEl"]);

// ---- walkthrough API, callable before the forge exists
let beatK = 1;

/** Walkthrough: the active beat (1 measure, 2 assay, 3 refine) picks the forge's pose (safe when the forge is off). */
export function setBeatPose(k: number): void {
  const kk = Math.min(3, Math.max(1, Math.round(k)));
  if (kk === beatK) return;
  beatK = kk;
  requestFrame();
}

/** the uniforms snapshotted in forgeStats.u (the ones the scroll and life move, plus the shape) */
const SNAPSHOT = ["u_scale", "u_heat", "u_spread", "u_heatX", "u_heatY", "u_spin", "u_tilt", "u_blockX", "u_blockY", "u_blockW", "u_blockH", "u_lightAz", "u_lightEl", "u_lightInt", "u_form", "u_dam", "u_damTwist", "u_glow", "u_speed"] as const;

/**
 * Forge statistics (tests, perf checks): `state` is the target key (a section, `walkthrough.<beat>`, or `from>to`
 * inside a hand-over), `erupt` the current eruption level e (0..1), `moving` whether what is drawn is still on its
 * way (a hand-over, a beat switch, settling), `breath` the breathing weight 0..1 and `offsets` its offsets, `u` the
 * last drawn uniforms (SNAPSHOT), `transition` a log of the current hand-over / beat switch (frames, lowest u_form,
 * highest breathing weight, highest u_damTwist, highest u_scale while it ran), `scale` the render scale.
 */
export const forgeStats = {
  draws: 0,
  running: false,
  /** the narrow page's light mode (initForge opts.narrow) */
  narrow: false,
  width: 0,
  height: 0,
  state: "",
  erupt: 0,
  scale: 0,
  cost: 0,
  moving: false,
  /** what is drawn has reached the scrubbed target (also inside a hand-over, where `moving` stays true) */
  settled: false,
  breath: 0,
  offsets: { spin: 0, tilt: 0, y: 0, az: 0 },
  u: {} as Record<string, number>,
  transition: { key: "", from: "", frames: 0, minForm: 1, maxBreath: 0, maxTwist: 0, maxScale: 0 },
};

/** each section's rest poses (the walkthrough: three beats) with their absolute spins; narrow: liquid and low */
function buildRests(spans: readonly SectionSpan[], narrow: boolean): Map<string, Uniforms[]> {
  const out = new Map<string, Uniforms[]>();
  const fin = (u: Uniforms, spin: number): Uniforms => {
    const v = { ...u, u_spin: spin, u_shade: Math.max(MIN_SHADE, u.u_shade as number), u_autoSpin: 0 };
    return narrow ? narrowPose(v) : v;
  };
  let heroSpin = 0;
  let spin = 0;
  spans.forEach((s, i) => {
    const poses = restPoses(s.key);
    const own = poses[0]!.u_spin as number;
    if (i === 0) {
      heroSpin = own;
      spin = own;
    } else if (i === spans.length - 1 && s.key === "close") {
      // the bookend: the hero's framing again, after at least one whole turn
      spin = heroSpin + 360 * Math.ceil((spin + 360 - heroSpin) / 360);
    } else spin = Math.max(spin + SPIN_ARRIVE, own + SPIN_ARRIVE * i);
    out.set(
      s.key,
      poses.map((u, k) => fin(u, spin + k * SPIN_BEAT)),
    );
  });
  return out;
}

const hump = (t: number) => (t <= 0 || t >= 1 ? 0 : t < 0.5 ? easeInOut(2 * t) : easeInOut(2 - 2 * t));
/** quadratic curve a -> b through m at t 0.5 */
const through = (a: number, m: number, b: number, t: number) => {
  const c = 2 * m - (a + b) / 2;
  return (1 - t) * (1 - t) * a + 2 * t * (1 - t) * c + t * t * b;
};

/**
 * Start the forge (live page only). Returns null (and creates nothing) when settled, reduced motion or without
 * WebGL: the page then runs settled (main.ts). While it runs, <html data-forge> makes the grounds transparent.
 * `?forge=0` also skips it (tracks without the canvas): behaviour tests that are not about the forge use it, because
 * the software WebGL renderer in headless Chromium is slow enough to make their timing flaky.
 *
 * `narrow` (the narrow page, src/page/mode.ts): a lighter background. The render scale is capped (resolution.ts
 * NARROW_MAX_SCALE), every draw waits for NARROW_FPS (scrolling or not), the poses are liquid only and sit low
 * (poses.ts narrowPose), no eruption, and the canvas is as tall as the largest viewport (100lvh).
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
    document.removeEventListener("lamp", onLamp);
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

  let rests = new Map<string, Uniforms[]>();
  let built: readonly SectionSpan[] = [];
  // the walkthrough's beat clock: from the beat value on screen to beat `to`
  let beatFrom: Uniforms | null = null;
  let beatTo = beatK;
  let beatStart = 0;
  let beatMs = 1;
  // what is drawn (before life): follows the target
  let drawn: Uniforms | null = null;
  let key = "";
  let breathW = 0;
  let glint: Glint | null = null;
  let glintAt = -Infinity;
  let time = 0;
  let lastDraw = 0;
  let lastBusy = -Infinity;
  let mouse: { x: number; y: number } | null = null;
  let force = true;

  const beats = () => rests.get("walkthrough") ?? [];
  const beatValue = (now: number): { u: Uniforms; t: number } => {
    const to = beats()[beatTo - 1]!;
    if (!beatFrom) return { u: to, t: 1 };
    const t = Math.min(1, (now - beatStart) / beatMs);
    return { u: mix(beatFrom, to, easeInOut(t)), t };
  };
  const restOf = (section: string, now: number): Uniforms => (section === "walkthrough" ? beatValue(now).u : rests.get(section)![0]!);

  interface Target {
    key: string;
    section: string;
    u: Uniforms;
    /** hand-over or beat switch progress (1 = at rest) */
    t: number;
    handover: boolean;
    e: number;
  }

  const targetOf = (f: Frame): Target => {
    const spans = f.spans;
    for (let i = 1; i < spans.length; i++) {
      const b = spans[i]!;
      if (f.y <= b.stops.y0 || f.y >= b.stops.y20) continue;
      const a = spans[i - 1]!;
      const t = (f.y - b.stops.y0) / Math.max(1, b.stops.y20 - b.stops.y0);
      const ua = restOf(a.key, f.now);
      const ub = restOf(b.key, f.now);
      const u = mix(ua, ub, easeInOut(t));
      const e = narrow ? 0 : hump(t);
      if (e > 0) {
        const peak = eruptionOf(a.key, b.key);
        const n = (k: string) => u[k] as number;
        u.u_scale = n("u_scale") + (peak.u_scale - n("u_scale")) * e;
        u.u_heat = n("u_heat") + (peak.u_heat - n("u_heat")) * e;
        u.u_spread = n("u_spread") + (peak.u_spread - n("u_spread")) * e;
        u.u_heatX = through(ua.u_heatX as number, MID.u_heatX, ub.u_heatX as number, t);
        u.u_heatY = through(ua.u_heatY as number, MID.u_heatY, ub.u_heatY as number, t);
      }
      return { key: `${a.key}>${b.key}`, section: t < 0.5 ? a.key : b.key, u, t, handover: true, e };
    }
    let s: SectionSpan = spans[0]!;
    for (const x of spans) if (f.y >= x.stops.y20 || (x.index === 0 && f.y >= x.stops.y0)) s = x;
    if (s.key === "walkthrough") {
      const bv = beatValue(f.now);
      return { key: `walkthrough.${["measure", "assay", "refine"][beatTo - 1]}`, section: s.key, u: bv.u, t: bv.t, handover: false, e: 0 };
    }
    return { key: s.key, section: s.key, u: rests.get(s.key)![0]!, t: 1, handover: false, e: 0 };
  };

  /** drawn += (target - drawn) * k; true while any uniform is still on its way */
  const settle = (target: Uniforms, k: number): boolean => {
    if (!drawn) {
      drawn = { ...target };
      return false;
    }
    let moving = false;
    for (const name in target) {
      const to = target[name]!;
      const at = drawn[name] ?? to;
      if (typeof to === "number") {
        const d = to - (at as number);
        if (Math.abs(d) <= (DEG.has(name) ? SETTLE_DEG : SETTLE_EPS)) drawn[name] = to;
        else {
          drawn[name] = (at as number) + d * k;
          moving = true;
        }
      } else {
        const v = at as Vec3;
        const far = to.some((c, i) => Math.abs(c - v[i]!) > SETTLE_EPS);
        drawn[name] = far ? (to.map((c, i) => v[i]! + (c - v[i]!) * k) as Vec3) : to;
        if (far) moving = true;
      }
    }
    return moving;
  };

  const startLog = (next: string, prev: string) => {
    forgeStats.transition = { key: next, from: prev, frames: 0, minForm: 1, maxBreath: 0, maxTwist: 0, maxScale: 0 };
  };

  const frame = (f: Frame): boolean => {
    if (!canvas || document.hidden) return false;
    if (f.spans.length === 0) return true;
    if (built !== f.spans) {
      // the rests depend on the section order only; rebuild after a layout (same keys)
      built = f.spans;
      rests = buildRests(f.spans, narrow);
      beatFrom = null;
    }
    // a beat switch starts from the beat value on screen
    if (beatK !== beatTo && beats().length) {
      const from = beatValue(f.now).u;
      const to = beats()[beatK - 1]!;
      beatMs = Math.abs((to.u_form as number) - (from.u_form as number)) > 0.3 ? BEAT_FORM_MS : BEAT_MS;
      beatFrom = from;
      beatTo = beatK;
      beatStart = f.now;
      // refine lands with a glint (the block shines)
      if (beatTo === 3) {
        glint = READ_GLINT;
        glintAt = f.now + beatMs;
      }
    }
    const tg = targetOf(f);
    if (tg.key !== key) {
      const prev = key;
      key = tg.key;
      forgeStats.state = key;
      if (prev) startLog(key, prev);
      // a rest lands after a hand-over: a glint when it has settled
      if (prev.includes(">") && !tg.handover) {
        glint = READ_GLINT;
        glintAt = f.now + SETTLE_MS / 2;
      }
    }
    forgeStats.erupt = tg.e;
    const target = { ...tg.u, u_shade: Math.max(MIN_SHADE, tg.u.u_shade as number), u_autoSpin: 0 };
    const settling = settle(target, follow(f.dt, SETTLE_MS / 3000));
    const moving = settling || tg.handover || tg.t < 1;
    breathW += ((moving ? 0 : 1) - breathW) * follow(f.dt, (moving ? BREATH_OUT_MS : BREATH_FADE_MS) / 3000);
    if (breathW > 0.999) breathW = 1;
    if (breathW < 0.001) breathW = 0;
    const b = breath(f.now / 1000, breathW);
    const u = applyLife(drawn!, {
      t: tg.t,
      sweep: tg.t < 1,
      reform: tg.handover,
      targetForm: tg.u.u_form as number,
      s: f.now / 1000,
      w: breathW,
      breath: b,
      mood: moodOf(tg.section),
      glint,
      glintLevel: glint ? glintLevel(glint, f.now - glintAt) : 0,
    });
    forgeStats.moving = moving;
    forgeStats.settled = !settling;
    forgeStats.breath = breathW;
    forgeStats.offsets = b;
    for (const k of SNAPSHOT) forgeStats.u[k] = u[k] as number;
    if (moving) {
      const tr = forgeStats.transition;
      tr.frames++;
      tr.minForm = Math.min(tr.minForm, u.u_form as number);
      tr.maxBreath = Math.max(tr.maxBreath, breathW);
      tr.maxTwist = Math.max(tr.maxTwist, u.u_damTwist as number);
      tr.maxScale = Math.max(tr.maxScale, u.u_scale as number);
    }
    const busy = f.busy || glideActive() || moving;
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
        canvas.draw(u, time, mouse);
        canvas.finish();
        if (res.report(performance.now() - t0)) {
          size();
          canvas.draw(u, time, mouse);
        }
        forgeStats.cost = res.cost;
      } else canvas.draw(u, time, mouse);
      forgeStats.draws++;
      if (!("forge" in html.dataset)) {
        html.dataset.forge = "";
        // the background fades in on its first frame (life.ts CANVAS_FADE_MS): the hero's blobs fade in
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
  // the gate: when its FAIL lamp lands, a light sweeps the block
  const onLamp = (e: Event) => {
    const el = e.target as Element;
    if (!(e as CustomEvent<LampEventDetail>).detail?.on || el.getAttribute("data-lamp") !== "fail" || !el.closest(".sec-gate")) return;
    glint = GATE;
    glintAt = performance.now();
    requestFrame();
  };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("pointermove", onPointer, { passive: true });
  document.addEventListener("lamp", onLamp);
  forgeStats.running = true;
  forgeStats.narrow = narrow;
  return { dispose };
}

