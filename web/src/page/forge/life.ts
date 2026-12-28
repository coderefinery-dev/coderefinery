import type { Uniforms, Vec3 } from "./poses";
import { hex } from "./poses";

/**
 * The forge's life on top of the scrubbed poses (states.ts): uniform offsets only, the shader is untouched.
 * Every amplitude, period and duration of it is here.
 *
 * 0. FADE IN. The canvas fades in (opacity 0 -> 1, CANVAS_FADE_MS) on its first frame: the hero's blobs fade in.
 * 1. BREATHING (idle). While nothing moves (no hand-over, no beat switch, settled), slow incommensurate sines move the
 *    object as if it rested in heat: spin, tilt, a float of its centre and the light azimuth (highlights glide across
 *    the faces). Its weight fades in over BREATH_FADE_MS once things have settled and out over BREATH_OUT_MS when they
 *    move again, so nothing jumps. Nothing faster than MIN_PERIOD_S.
 * 2. MOODS (idle, same weight). Liquid states (target u_form < LIQUID_BELOW) sway their u_form (two sines) so the
 *    blobs split and merge: the hero slowly, why hot and cold (below), the walkthrough's measure calm. Why's metal
 *    also drifts (u_blockX) and runs a HOT / COLD cycle on the METAL only: glow, glow colour, light intensity and its
 *    form (hot = more molten, cold = crusting) swing between a cooling dull state and a bright hot one, irregularly
 *    (two sines). The lava (u_heat) never takes part: it stays calm behind the text.
 * 3. GLINT. The light azimuth sweeps +SWEEP_AZ through the middle of every hand-over and beat switch and back. When a
 *    section's rest lands (or the walkthrough's refine): u_lightInt +LAND_GLINT over LAND_UP_MS, back over
 *    LAND_DOWN_MS. The gate's FAIL lamp lands with a stronger one (GATE_GLINT, GATE_SWEEP_AZ, GATE_DOWN_MS). Glints run
 *    on their own clock.
 * 4. RE-FORM (section to section). The block softens and re-forms while its shape changes: u_form dips to
 *    1 - FORM_DIP at the hand-over's midpoint (only where the target form is 1) and the Damascus twist rises
 *    +TWIST_RISE (only where u_dam > 0), so the pattern swirls through the eruption.
 *
 * Every transition curve is zero at both ends (sin^2), so a hand-over starts and lands without a jump.
 */

/** the canvas fades in over this on its first frame, ms */
export const CANVAS_FADE_MS = 1200;

/** breathing (and the moods) fade in over this once things have settled, and out over BREATH_OUT_MS when they move, ms */
export const BREATH_FADE_MS = 600;
export const BREATH_OUT_MS = 200;
/** no breathing component is faster than this, s (it must read as a block resting in heat, not as animation) */
export const MIN_PERIOD_S = 6;
/** spin, ± degrees, period s */
export const BREATH_SPIN = 4;
export const BREATH_SPIN_S = 9.1;
/** tilt, ± degrees, period s */
export const BREATH_TILT = 2.5;
export const BREATH_TILT_S = 13.3;
/** float of the block centre, ± u_blockY (viewport heights), period s */
export const BREATH_FLOAT = 0.006;
export const BREATH_FLOAT_S = 7.3;
/** light azimuth, ± degrees, period s */
export const BREATH_LIGHT = 18;
export const BREATH_LIGHT_S = 17.1;

/** a state whose target u_form is below this is liquid: its form sways (the mood of its section) */
export const LIQUID_BELOW = 0.7;
export interface Mood {
  /** ± u_form, split 60 / 40 over the two periods */
  sway: number;
  /** the two sway periods, s */
  periods: readonly [number, number];
  /** the hot / cold cycle runs (on the metal) */
  hotCold?: boolean;
  /** ± u_blockX drift of the metal, over the two sway periods x DRIFT_SLOW (0: none) */
  drift?: number;
}
/** the drift runs this much slower than the sway */
export const DRIFT_SLOW = 2.7;
/** hero: floating blobs around its pose (u_form 0.48) -> 0.36 .. 0.60, never the block */
export const MOOD_HERO: Mood = { sway: 0.12, periods: [8.3, 12.7] };
/**
 * why: liquid metal that swings hot / cold (0.55 ± 0.06 sway ± HOTCOLD_FORM -> 0.41 .. 0.69), restless (the only
 * periods under MIN_PERIOD_S), drifting ± 0.03 viewport widths in the left half
 */
export const MOOD_WHY: Mood = { sway: 0.06, periods: [2.3, 3.7], hotCold: true, drift: 0.03 };
/** the walkthrough's measure and any other liquid state */
export const MOOD_LIQUID: Mood = { sway: 0.05, periods: [9.7, 14.3] };
const MOODS: Record<string, Mood> = { hero: MOOD_HERO, why: MOOD_WHY };
export const moodOf = (section: string): Mood => MOODS[section] ?? MOOD_LIQUID;

/** hot / cold cycle (why): h = 0.5 + 0.3 sin(2 pi s / A) + 0.2 sin(2 pi s / B + phase), 0 cold .. 1 hot */
export const HOTCOLD_S: readonly [number, number] = [5.3, 8.9];
export const COLD = { u_glow: 0.25, u_glowCol: "#7A2408", u_lightInt: 0.8 };
export const HOT = { u_glow: 1.3, u_glowCol: "#FFA030", u_lightInt: 1.6 };
/** the hot / cold cycle also moves the metal's form: ± this (hot = lower = more molten) */
export const HOTCOLD_FORM = 0.08;

/** light azimuth sweep through the middle of every hand-over and beat switch, degrees */
export const SWEEP_AZ = 60;
/** a rest pose landed: light intensity glint, up / down, ms */
export const LAND_GLINT = 0.4;
export const LAND_UP_MS = 250;
export const LAND_DOWN_MS = 500;
/** the gate's FAIL lamp lands: a stronger, longer glint with its own light sweep across the block */
export const GATE_GLINT = 0.9;
export const GATE_SWEEP_AZ = 90;
export const GATE_DOWN_MS = 900;

/** section to section: u_form dips from 1 to 1 - FORM_DIP at the hand-over's midpoint */
export const FORM_DIP = 0.1;
/** section to section: the Damascus twist rises by this at the midpoint (where u_dam > 0) */
export const TWIST_RISE = 0.6;
/** shader ranges the offsets keep to (designs/shaders/molten-metal.glsl annotations) */
const TWIST_MAX = 3;
const LIGHT_INT_MAX = 3;

const TAU = Math.PI * 2;
const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const wave = (s: number, period: number, phase = 0) => Math.sin((TAU * s) / period + phase);

/** 0 at both ends, 1 at the midpoint, zero slope at the ends: sin^2(pi t) */
export const bump = (t: number): number => (t <= 0 || t >= 1 ? 0 : Math.sin(Math.PI * t) ** 2);

export interface Breath {
  spin: number;
  tilt: number;
  y: number;
  az: number;
}

/** breathing offsets at `s` seconds (own clock), weighted by `w` 0..1. The phases are offset so the start is not a common zero. */
export function breath(s: number, w: number): Breath {
  return {
    spin: w * BREATH_SPIN * wave(s, BREATH_SPIN_S),
    tilt: w * BREATH_TILT * wave(s, BREATH_TILT_S, 1.3),
    y: w * BREATH_FLOAT * wave(s, BREATH_FLOAT_S, 2.1),
    az: w * BREATH_LIGHT * wave(s, BREATH_LIGHT_S, 0.7),
  };
}


/** u_form sway of a liquid mood at `s` seconds, ± mood.sway */
export const formSway = (m: Mood, s: number): number => m.sway * (0.6 * wave(s, m.periods[0]) + 0.4 * wave(s, m.periods[1], 1.1));

/** hot / cold level at `s` seconds, 0 (cold) .. 1 (hot) */
export const hotLevel = (s: number): number => 0.5 + 0.3 * wave(s, HOTCOLD_S[0]) + 0.2 * wave(s, HOTCOLD_S[1], 1.9);

export interface Glint {
  /** extra u_lightInt at the peak */
  amp: number;
  /** extra light azimuth over the glint, degrees at the peak (0: none) */
  sweep: number;
  up: number;
  down: number;
}
export const READ_GLINT: Glint = { amp: LAND_GLINT, sweep: 0, up: LAND_UP_MS, down: LAND_DOWN_MS };
export const GATE: Glint = { amp: GATE_GLINT, sweep: GATE_SWEEP_AZ, up: LAND_UP_MS, down: GATE_DOWN_MS };

/** glint level 0..1, `ms` after the landing (eased up, eased down, then 0) */
export function glintLevel(g: Glint, ms: number): number {
  if (ms < 0 || ms >= g.up + g.down) return 0;
  return ms < g.up ? smooth(ms / g.up) : 1 - smooth((ms - g.up) / g.down);
}

export interface LifeInput {
  /** hand-over or beat switch progress 0..1; 1 = at rest */
  t: number;
  /** the running hand-over or beat switch sweeps the light */
  sweep: boolean;
  /** a hand-over between two sections (re-form) */
  reform: boolean;
  /** the target's form (the dip only applies where it is 1; below LIQUID_BELOW the mood sways it) */
  targetForm: number;
  /** life clock, s */
  s: number;
  /** idle weight 0..1 (breathing and moods) */
  w: number;
  /** breathing offsets (already weighted) */
  breath: Breath;
  /** mood of the current section */
  mood: Mood;
  /** the running glint and its level 0..1 */
  glint: Glint | null;
  glintLevel: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const COLD_COL = hex(COLD.u_glowCol);
const HOT_COL = hex(HOT.u_glowCol);

/** The uniforms drawn: `u` (the scrubbed, settled value) + the life offsets. Returns a new object. */
export function applyLife(u: Uniforms, l: LifeInput): Uniforms {
  const out: Uniforms = { ...u };
  const n = (k: string) => out[k] as number;
  const b = l.t < 1 ? bump(l.t) : 0;
  out.u_spin = n("u_spin") + l.breath.spin;
  out.u_tilt = n("u_tilt") + l.breath.tilt;
  out.u_blockY = n("u_blockY") + l.breath.y;
  out.u_lightAz = n("u_lightAz") + l.breath.az + (l.sweep ? SWEEP_AZ * b : 0);
  if (l.w > 0 && l.targetForm < LIQUID_BELOW) {
    out.u_form = Math.max(0, n("u_form") + l.w * formSway(l.mood, l.s));
    if (l.mood.drift) {
      const [a, b] = l.mood.periods;
      out.u_blockX = n("u_blockX") + l.w * l.mood.drift * (0.6 * wave(l.s, a * DRIFT_SLOW, 0.4) + 0.4 * wave(l.s, b * DRIFT_SLOW, 2.2));
    }
    if (l.mood.hotCold) {
      const h = hotLevel(l.s);
      out.u_form = Math.max(0, n("u_form") + l.w * HOTCOLD_FORM * (1 - 2 * h));
      out.u_glow = lerp(n("u_glow"), lerp(COLD.u_glow, HOT.u_glow, h), l.w);
      out.u_lightInt = lerp(n("u_lightInt"), lerp(COLD.u_lightInt, HOT.u_lightInt, h), l.w);
      out.u_glowCol = lerp3(out.u_glowCol as Vec3, lerp3(COLD_COL, HOT_COL, h), l.w);
    }
  }
  if (l.glint && l.glintLevel > 0) {
    out.u_lightInt = Math.min(LIGHT_INT_MAX, n("u_lightInt") + l.glint.amp * l.glintLevel);
    out.u_lightAz = n("u_lightAz") + l.glint.sweep * l.glintLevel;
  }
  if (l.reform && b > 0) {
    if (l.targetForm >= 1) out.u_form = Math.min(n("u_form"), 1 - FORM_DIP * b);
    if (n("u_dam") > 0) out.u_damTwist = Math.min(TWIST_MAX, n("u_damTwist") + TWIST_RISE * b);
  }
  return out;
}
