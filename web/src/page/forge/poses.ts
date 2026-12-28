import raw from "../../gl/poses.json";

/**
 * Shader poses (web/src/gl/poses.json, the source). A pose is a full set of the
 * shader's uniforms: `base` plus the named overrides. Colours ("#rrggbb") become [r, g, b] in 0..1.
 *
 * v5: one rest pose per section (u_scale 0.72, heat 0.8, spread 0.9, the heat centre and the metal in the section's
 * clean area) and three for the walkthrough's beats; `transition` holds the eruption between sections.
 */
export type Vec3 = [number, number, number];
export type Uniforms = Record<string, number | Vec3>;
type RawPose = Record<string, number | string>;

interface Eruption {
  u_scale: number;
  u_heat: number;
  u_spread: number;
}
interface RawData {
  base: RawPose;
  poses: Record<string, RawPose>;
  transition: { peak: Eruption; minorPeak: Eruption; mid: { u_heatX: number; u_heatY: number }; handovers: { from: string; to: string; kind: "major" | "minor" }[] };
}
const data = raw as unknown as RawData;

export const hex = (c: string): Vec3 => {
  const n = parseInt(c.replace("#", ""), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

const parse = (p: RawPose): Uniforms => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "string" ? hex(v) : v]));

const BASE = parse(data.base);

/** base + the named pose's overrides + extra overrides. Unknown names throw. */
export function pose(name: string, extra: RawPose = {}): Uniforms {
  const o = data.poses[name];
  if (!o) throw new Error(`forge: unknown pose "${name}" (poses.json has ${Object.keys(data.poses).join(", ")})`);
  return Object.assign({ ...BASE }, parse(o), parse(extra));
}

/** Linear blend of two poses (colours per channel). Keys missing in b keep a's value. */
export function mix(a: Uniforms, b: Uniforms, t: number): Uniforms {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const out: Uniforms = {};
  for (const k in a) {
    const x = a[k]!;
    const y = b[k] ?? x;
    out[k] = typeof x === "number" ? x + ((y as number) - x) * t : ([0, 1, 2].map((i) => x[i]! + ((y as Vec3)[i]! - x[i]!) * t) as Vec3);
  }
  return out;
}

/** the walkthrough's beats, in order (poses.json walkthrough.<beat>) */
export const BEAT_POSES = ["walkthrough.measure", "walkthrough.assay", "walkthrough.refine"] as const;

/** a section's rest poses: one, or the walkthrough's three beats */
export function restPoses(key: string): Uniforms[] {
  return key === "walkthrough" ? BEAT_POSES.map((b) => pose(b)) : [pose(key)];
}

/**
 * The eruption of a hand-over from `from` to `to` (poses.json `transition`): the peak u_scale / heat / spread. Major
 * hand-overs peak at 1.7, the others at 1.2.
 */
export function eruptionOf(from: string, to: string): Eruption & { kind: "major" | "minor" } {
  const h = data.transition.handovers.find((x) => (x.from === from && x.to === to) || (x.from === to && x.to === from));
  const kind = h?.kind ?? "minor";
  return { ...(kind === "major" ? data.transition.peak : data.transition.minorPeak), kind };
}

/** the heat centre's mid point during a hand-over (it glides old clean area -> MID -> new clean area) */
export const MID = data.transition.mid;

/**
 * The narrow page (phones, tablets; src/page/mode.ts). Liquid only: a pose whose metal is solid (u_form at or above
 * NARROW_SOLID) becomes molten blobs at NARROW_FORM, so the block is never raymarched; liquid poses keep their own
 * form (hero, why, walkthrough measure). Copy spans the whole width of a portrait screen, so the metal sinks to the
 * bottom edge (u_blockY at least NARROW_Y, at most NARROW_H tall) and the lava's heat is parked off the bottom-right
 * corner and kept dim (NARROW_HEAT). Colours, light, spin and Damascus stay the section's. No eruption (states.ts).
 */
export const NARROW_SOLID = 0.7;
export const NARROW_FORM = 0.5;
export const NARROW_Y = 1.12;
export const NARROW_H = 0.3;
export const NARROW_HEAT = { u_heat: 0.3, u_heatX: 1.15, u_heatY: 1.2, u_spread: 0.7, u_shade: 1 };

export function narrowPose(u: Uniforms): Uniforms {
  const n = (k: string) => u[k] as number;
  return {
    ...u,
    u_form: n("u_form") >= NARROW_SOLID ? NARROW_FORM : n("u_form"),
    u_blockY: Math.max(NARROW_Y, n("u_blockY")),
    u_blockH: Math.min(NARROW_H, n("u_blockH")),
    u_heat: Math.min(NARROW_HEAT.u_heat, n("u_heat")),
    u_heatX: NARROW_HEAT.u_heatX,
    u_heatY: NARROW_HEAT.u_heatY,
    u_spread: Math.min(NARROW_HEAT.u_spread, n("u_spread")),
    u_shade: NARROW_HEAT.u_shade,
  };
}
