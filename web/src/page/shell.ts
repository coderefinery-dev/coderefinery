import type { SectionDef, TrackViewport } from "../sections";
import { computeFit, type Fit } from "./fit";
import { requestFrame } from "./loop";
import { setLayout, timeline, progressOf, type SectionSpan } from "./timeline";
import { CONTENT_END, ENTER_END, HOLD_END, SPAN_MULT, trackY, type TrackStops } from "./tracks";

/**
 * Page shell (index.html only). Two layouts:
 *
 * Tracks (live page, src/page/tracks.ts): every section is a full-viewport stage pinned over its own runway.
 *
 *   [data-section-root=<key>]  slot: height = its runway + one viewport; overlaps the next slot by one viewport
 *     .slot__stage             position sticky, top 0, height = the viewport, the section ground
 *       .slot__box             the 1440-wide block; scale(s), s = min(S, vh / design height), horizontally centred, at the stage top
 *
 *   The next slot starts where this section's 0.9 meets the next one's 0.2 (its stage then reaches the viewport top),
 *   so the next stage slides in over this one while it is still pinned. The hero's runway starts at P = 0.7 (scroll 0);
 *   the page ends at the last section's 0.9.
 *
 * Settled (?settled=1, reduced motion, no WebGL): the blocks in normal flow at their design height x S, no stage.
 *
 * Narrow (below src/page/mode.ts NARROW_BELOW, live or settled): the sections in flow at the viewport width and their
 * content height (no scale, no stage); see `narrow()` below.
 *
 * S = min(1.5, vw / 1440) (fit by width), so nothing scrolls sideways. Heights are measured on resize / layout only
 * (ResizeObserver on the boxes, fonts ready), never per frame.
 */
export interface PageSlot {
  def: SectionDef;
  slot: HTMLElement;
  /** where the section mounts */
  box: HTMLElement;
}

/** Build the slot elements for one section (the caller mounts the section into `box`). */
export function createSlot(def: SectionDef, tracks: boolean): PageSlot {
  const slot = document.createElement("div");
  slot.dataset.sectionRoot = def.key;
  slot.className = "slot";
  const box = document.createElement("div");
  box.className = "slot__box";
  box.dataset.box = def.key;
  if (tracks) {
    const stage = document.createElement("div");
    stage.className = "slot__stage";
    stage.append(box);
    slot.append(stage);
  } else slot.append(box);
  return { def, slot, box };
}

const holdOf = (def: SectionDef, v: TrackViewport, L: number) => Math.max(1, def.hold?.length?.(v) ?? (HOLD_END - CONTENT_END) * L);

/**
 * Narrow (src/page/mode.ts): the sections in flow at the viewport width and their content height, no scale, no
 * stage. Each section's stops follow its top through the viewport, so the forge picks its states from the same
 * spans: P 0 when its top reaches NARROW_ARRIVE of the viewport height, 0.7 (read) at NARROW_READ, 0.9 when its
 * bottom reaches the viewport bottom, 1 when it has left.
 */
export const NARROW_ARRIVE = 0.6;
export const NARROW_READ = 0.25;

function narrowStops(top: number, bottom: number, vh: number, end: number): TrackStops {
  // a short last section never reaches NARROW_READ: it reads at the page end (`end`, the largest scrollY)
  const y70 = Math.min(top - NARROW_READ * vh, end);
  const y0 = Math.min(top - NARROW_ARRIVE * vh, y70 - 1);
  const y20 = y0 + ((y70 - y0) * ENTER_END) / CONTENT_END;
  const y90 = Math.max(y70, Math.min(bottom - vh, end));
  return { y0, y20, y70, y90, y100: Math.max(y90, bottom) };
}

export type PageMode = "tracks" | "flow" | "narrow";

export function initPage(slots: readonly PageSlot[], mode: PageMode): () => void {
  const html = document.documentElement;
  const tracks = mode === "tracks";
  if (tracks) html.dataset.tracks = "";
  let first = true;

  function narrow(fit: Fit): SectionSpan[] {
    const y = window.scrollY;
    for (const p of slots) {
      p.box.style.transform = "";
      p.slot.style.height = "";
      p.slot.style.marginBottom = "";
    }
    const end = Math.max(0, document.documentElement.scrollHeight - fit.vh);
    return slots.map((p, index) => {
      const r = p.slot.getBoundingClientRect();
      const top = r.top + y;
      const bottom = r.bottom + y;
      return { key: p.def.key, index, top, bottom, block: r.height, scale: 1, stops: narrowStops(top, bottom, fit.vh, end), hold: 0, snaps: [] };
    });
  }

  function flow(fit: Fit): SectionSpan[] {
    const S = fit.scale;
    const y = window.scrollY;
    return slots.map((p, index) => {
      const h = p.box.offsetHeight;
      p.box.style.transform = S === 1 ? "" : `scale(${S})`;
      p.slot.style.height = `${h * S}px`;
      const r = p.slot.getBoundingClientRect();
      const at = r.top + y;
      const stops: TrackStops = { y0: at, y20: at, y70: at, y90: at, y100: at };
      return { key: p.def.key, index, top: at, bottom: r.bottom + y, block: h * S, scale: S, stops, hold: 0, snaps: [] };
    });
  }

  function staged(fit: Fit): SectionSpan[] {
    const S = fit.scale;
    const vh = fit.vh;
    const E = vh;
    const L = SPAN_MULT * E;
    const C = (CONTENT_END - ENTER_END) * L;
    const V = (1 - HOLD_END) * L;
    const out: SectionSpan[] = [];
    slots.forEach((p, index) => {
      const h = p.box.offsetHeight;
      const s = h > 0 ? Math.min(S, vh / h) : S;
      const block = h * s;
      p.box.style.transform = s === 1 ? "" : `scale(${s})`;
      // the hero has no hold: the first scroll down leaves it (glide.ts)
      const hold = index === 0 ? 1 : holdOf(p.def, fit, L);
      const prev = out[index - 1];
      const y0 = prev ? prev.stops.y90 : -C - E;
      const stops: TrackStops = { y0, y20: y0 + E, y70: y0 + E + C, y90: y0 + E + C + hold, y100: y0 + E + C + hold + V };
      const snaps = (p.def.hold?.snap ?? []).map((at) => stops.y70 + at * hold);
      out.push({ key: p.def.key, index, top: index === 0 ? 0 : stops.y20, bottom: 0, block, scale: s, stops, hold, snaps });
    });
    out.forEach((s, i) => {
      const next = out[i + 1];
      const p = slots[i]!;
      // pinned until the next stage reaches the viewport top; the last one until the page ends (its 0.9)
      s.bottom = next ? next.top + vh : s.stops.y90 + vh;
      p.slot.style.height = `${s.bottom - s.top}px`;
      p.slot.style.marginBottom = next ? `${-vh}px` : "";
    });
    return out;
  }

  let disposed = false;
  function layout() {
    if (disposed) return;
    const fit: Fit = mode === "narrow" ? { ...computeFit(), scale: 1 } : computeFit();
    html.style.setProperty("--page-scale", String(fit.scale));
    html.style.setProperty("--vh", `${fit.vh}px`);
    // keep the reader where they were (section + P) across a re-measure
    const anchor = tracks && !first ? anchorOf(window.scrollY) : null;
    const spans = tracks ? staged(fit) : mode === "narrow" ? narrow(fit) : flow(fit);
    setLayout(fit, spans);
    if (anchor) {
      const s = spans.find((x) => x.key === anchor.key);
      if (s) window.scrollTo({ top: Math.max(0, trackY(s.stops, anchor.p)), behavior: "instant" });
    }
    first = false;
    requestFrame();
  }

  layout();
  const onScroll = () => requestFrame();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", layout);
  // section content (fonts, a state change) can change a block's height after mount
  const ro = new ResizeObserver(() => layout());
  for (const p of slots) ro.observe(p.box);
  void document.fonts?.ready.then(layout);
  return () => {
    disposed = true;
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", layout);
    ro.disconnect();
    delete html.dataset.tracks;
  };
}

/** The section the reader is in at scroll y (the last one whose runway has started) and its P. */
export function anchorOf(y: number): { key: string; p: number } | null {
  let a: SectionSpan | undefined;
  for (const s of timeline.spans) if (y >= s.stops.y0) a = s;
  return a ? { key: a.key, p: progressOf(a, y) } : null;
}
