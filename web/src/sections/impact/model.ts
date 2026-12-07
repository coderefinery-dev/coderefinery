import { contentOf, holdOf } from "../../page/tracks";

/** The scrubbed story of impact: k1 (all running) -> k2 (footprints matched) -> final (3 ran). Real data: flask, 2026-11-09. */
export const COLS = 26;
export const TESTS = 494;
export const PITCH = 22;
export const FIELD_X = 700;
export const FIELD_Y = 212;
/** the three tests whose footprints touch the change: cell index in the 26-wide grid */
export const LIT = [5 * COLS + 19, 7 * COLS + 4, 12 * COLS + 11];

export interface Model {
  flood: number; // 0..1 share of the field that has appeared
  chip: boolean;
  draw: number; // 0..1 footprint lines drawn
  dim: boolean; // unmatched dimmed
  fin: boolean;
  shares: number; // 0..1
  floor: number; // 0..1 floor beam drawn
}

const K1: Model = { flood: 1, chip: false, draw: 0, dim: false, fin: false, shares: 0, floor: 0 };
const K2: Model = { flood: 1, chip: true, draw: 1, dim: true, fin: false, shares: 0, floor: 0 };
const FINAL: Model = { ...K2, fin: true, shares: 1, floor: 1 };

export const settledModel = (state: string): Model => (state === "k1" ? K1 : state === "k2" ? K2 : FINAL);

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Track progress P -> model. Content phase (0.2 -> 0.7): the field floods in over its last 40 % (after the title,
 * lede and stage list), so k1 is whole at 0.7. Hold (0.7 -> 0.9, h 0..1): k1 holds, then the chip and the footprints
 * (k2), then final (3 ran, the floor, the shares), which holds over the last 30 % of the hold.
 */
export function fromTrack(p: number): Model {
  return story(clamp((contentOf(p) - 0.6) / 0.4), holdOf(p));
}

/**
 * The narrow page (no hold): t 0..1 is the figure's own way through the viewport (impact.ts). The field floods in over
 * the first VIEW_FLOOD, then the hold's story runs over the rest (k2, then final from t ~0.59, the shares by ~0.78).
 */
export const VIEW_FLOOD = 0.25;
export const fromView = (t: number): Model => story(clamp(t / VIEW_FLOOD), clamp((t - VIEW_FLOOD) / (1 - VIEW_FLOOD)));

/** the field flooded to `flood`, then the story at hold progress h: k1 holds, the chip and footprints (k2), final */
function story(flood: number, h: number): Model {
  return {
    flood,
    chip: h >= 0.12,
    draw: clamp((h - 0.12) / 0.15),
    dim: h >= 0.24,
    fin: h >= 0.45,
    shares: clamp((h - 0.5) / 0.2),
    floor: clamp((h - 0.45) / 0.1),
  };
}

/** the StageList row (0-based) that follows a model: 1 during k1, 2 during k2, 3 at final */
export const activeStage = (m: Model): number => (m.fin ? 2 : m.chip ? 1 : 0);
