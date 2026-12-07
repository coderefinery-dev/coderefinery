import raw from "../../gl/poses.json";

/**
 * Shader poses (copy of designs/exports/v4/poses.json, synced by scripts/sync-forge.mjs). A pose is a full set of
 * the shader's uniforms: `base` plus the named overrides. Colours ("#rrggbb") become [r, g, b] in 0..1.
 */
export type Vec3 = [number, number, number];
export type Uniforms = Record<string, number | Vec3>;
type RawPose = Record<string, number | string>;

const data = raw as unknown as { base: RawPose; poses: Record<string, RawPose>; shapes?: Record<string, RawPose> };

export const hex = (c: string): Vec3 => {
  const n = parseInt(c.replace("#", ""), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

const parse = (p: RawPose): Uniforms => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "string" ? hex(v) : v]));

const BASE = parse(data.base);

/** base + the named poses' overrides (later names win) + extra overrides. Unknown names throw. */
export function pose(names: string | readonly string[], extra: RawPose = {}): Uniforms {
  const out: Uniforms = { ...BASE };
  for (const name of typeof names === "string" ? [names] : names) {
    const o = data.poses[name];
    if (!o) throw new Error(`forge: unknown pose "${name}" (poses.json has ${Object.keys(data.poses).join(", ")})`);
    Object.assign(out, parse(o));
  }
  return Object.assign(out, parse(extra));
}

/** Linear blend of two poses (colours per channel). Keys missing in b keep a's value. */
export function mix(a: Uniforms, b: Uniforms, t: number): Uniforms {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const out: Uniforms = {};
  for (const k in a) {
    const x = a[k]!;
    const y = b[k] ?? x;
    out[k] = typeof x === "number" ? x + ((y as number) - x) * t : [0, 1, 2].map((i) => x[i]! + ((y as Vec3)[i]! - x[i]!) * t) as Vec3;
  }
  return out;
}

// ---- per-section arrive / read poses (sections without their own card reuse section.arrive / section.read)
const DAM_GATE = { u_dam: 1, u_damLayers: 32, u_damTwist: 1.8 };
const FURNACE = { u_steel: "#110B09" };

interface Shape {
  u_blockW?: number;
  u_blockH?: number;
}
/** a section's block proportions (poses.json `shapes`): u_blockW / u_blockH, either may be absent */
export const shapeOf = (key: string): Shape => {
  const s = data.shapes?.[key];
  return s && typeof s === "object" ? (s as Shape) : {};
};
/** the section's shape on a pose: the width always, the size (u_blockH) on read poses only */
const shaped = (u: Uniforms, key: string, read: boolean): Uniforms => {
  const s = shapeOf(key);
  const out = { ...u };
  if (s.u_blockW !== undefined) out.u_blockW = s.u_blockW;
  if (read && s.u_blockH !== undefined) out.u_blockH = s.u_blockH;
  return out;
};

export interface SectionPoses {
  arrive: Uniforms;
  read: Uniforms;
}

/**
 * Arrive / read poses of a section. The hero, inspection and answer are liquid (hero.blobs, liquid.<key>: the block
 * forms in steps 03); inspection / impact / legacy carry u_steel #110B09 (their furnace grounds); after the steps
 * block Damascus stays at the gate values; release is the bookend (one pose, the block).
 * The hero and steps have their own: heroForm(t) / steps.0k. Each section carries its shape (shapeOf).
 */
export function sectionPoses(key: string, afterSteps: boolean): SectionPoses {
  const p = rawSectionPoses(key, afterSteps);
  return { arrive: shaped(p.arrive, key, false), read: shaped(p.read, key, true) };
}

function rawSectionPoses(key: string, afterSteps: boolean): SectionPoses {
  const dam = afterSteps ? DAM_GATE : {};
  switch (key) {
    case "hero":
      return { arrive: pose("hero.blobs"), read: pose("hero.blobs") };
    case "inspection":
      return { arrive: pose(["section.arrive", "liquid.inspection"], FURNACE), read: pose(["inspection.read", "liquid.inspection"]) };
    case "answer":
      return { arrive: pose(["section.arrive", "liquid.answer"]), read: pose(["section.read", "liquid.answer"]) };
    case "impact":
      return { arrive: pose("section.arrive", { ...FURNACE, ...DAM_GATE }), read: pose("impact.read") };
    case "legacy":
      return { arrive: pose("section.arrive", { ...FURNACE, ...dam }), read: pose("section.read", { ...FURNACE, ...dam }) };
    case "release":
      return { arrive: pose("release"), read: pose("release") };
    default:
      return { arrive: pose("section.arrive", dam), read: pose("section.read", dam) };
  }
}

/** steps.01 ... steps.05, in the steps' shape (its width; each step keeps its own size, and its own width if it has one) */
export function stepPose(k: number): Uniforms {
  const name = `steps.0${k}`;
  const own = data.poses[name]?.u_blockW;
  const u = shaped(pose(name), "steps", false);
  return typeof own === "number" ? { ...u, u_blockW: own } : u;
}

const HERO = [pose("hero.top"), pose("hero.blobs")] as const;
/** the hero's pour: t 0..1 = lake (hero.top) -> floating molten blobs (hero.blobs); it never forms the block */
export const heroForm = (t: number): Uniforms => mix(HERO[0], HERO[1], t);

/**
 * The narrow page (phones, tablets; src/page/mode.ts). Liquid only: a pose whose metal is solid (u_form at or above
 * NARROW_SOLID) becomes molten blobs at NARROW_FORM, so the block is never raymarched; liquid poses keep their own
 * form (the hero's pour, inspection, answer, steps 01-02). Copy spans the whole width of a portrait screen, so the
 * metal sinks to the bottom edge (u_blockY at least NARROW_Y, at most NARROW_H tall) and the lava's heat is parked
 * off the bottom-right corner and kept dim (NARROW_HEAT). Colours, light, spin and Damascus stay the section's.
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
