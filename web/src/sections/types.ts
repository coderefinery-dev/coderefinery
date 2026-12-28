export interface MountOpts {
  /** state key from the URL contract (e.g. "final", "measure") */
  state?: string;
  /** render the final state immediately: no motion, no transitions, no stage */
  settled?: boolean;
  /**
   * the narrow page (src/page/mode.ts): fluid at the viewport width, content height, no stage and no hold. Render
   * without a fixed design height; a section whose story is scrubbed across its hold gives it another driver.
   */
  narrow?: boolean;
}

/** Viewport facts a hold length may use. `scale` is the page fit, min(1.5, vw / 1440). */
export interface TrackViewport {
  vw: number;
  vh: number;
  scale: number;
}

/**
 * A section's hold phase on the live page (src/page/tracks.ts): by default one viewport of scroll (20 % of a span of
 * five viewports) where nothing moves. A section that scrubs its own story across the hold (the walkthrough) makes it
 * longer and reads its progress with `onHold(key, fn)` (src/page/track.ts). Settled / reduced motion: no hold.
 */
export interface HoldSpec {
  /** scroll length of the hold, viewport px (re-evaluated on resize) */
  length?: (v: TrackViewport) => number;
  /** proximity scroll-snap points inside the hold, as hold progress values in 0..1 (the only snap points of the page) */
  snap?: readonly number[];
}

export interface SectionDef {
  key: string;
  /** all states a section can render for frame.html */
  states: readonly string[];
  /** state used by the full page */
  defaultState: string;
  /** design height (px at scale 1, 1440 wide) of each state: frame.html's viewport and the manifest use it */
  heights: Readonly<Record<string, number>>;
  /** live page only: a longer hold scrubbed by the section (the walkthrough) */
  hold?: HoldSpec;
  /** render into root (replace its content). May return a dispose function. */
  mount(root: HTMLElement, opts: MountOpts): void | (() => void);
}
