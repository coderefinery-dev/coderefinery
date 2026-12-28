/**
 * Window -> page fit. Every section is a 1440-wide block of its natural design height; the page scales all of them
 * by the same factor so text never jumps between sections. Fit by width only.
 */
export const DESIGN_W = 1440;
/** Largest upscale: 1920 -> 1.333, 2160 and wider -> 1.5 (the slot ground fills the rest). */
export const MAX_SCALE = 1.5;

export interface Fit {
  /** layout viewport width (no scrollbar) and height, px */
  vw: number;
  vh: number;
  /** min(MAX_SCALE, vw / 1440); below 1024 px it keeps shrinking (no phone design yet, but never a sideways scroll) */
  scale: number;
}

export function computeFit(vw = document.documentElement.clientWidth, vh = window.innerHeight): Fit {
  return { vw, vh, scale: Math.min(MAX_SCALE, vw / DESIGN_W) };
}
