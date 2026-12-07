import { follow, onFrame, type Frame } from "../page/loop";
import { progressOf, timeline } from "../page/timeline";
import { contentOf, ENTER_END, ITEM_SHARE, MAIN_FROM } from "../page/tracks";
import { clamp01, easeOutCubic, easeReveal } from "./ease";
import { lampOn } from "./lamp";
import { speedCounter } from "./speed-counter";

/**
 * Reveal preset (spec qlRal), driven by the section's track progress P (src/page/tracks.ts).
 *
 * Markup: `data-reveal` on a group; its items are the descendants with `data-i` (ordered by the number, ties in DOM
 * order) whose nearest group is this one, or, when it has none, its element children in DOM order. Each item gets
 * `data-rv` and a `--p` (0..1) that CSS maps to opacity 0 -> 1 and translateY 16 -> 0 px (src/styles/motion.css).
 *
 * Modes (`data-reveal="<mode>"`):
 * - "" (default, track): the section's items, all its track groups in page order, form one sequence:
 *   - main items (`data-main`, or the first item of the sequence when none is marked: the headline) show during the
 *     enter phase, P MAIN_FROM -> 0.2 (30 ms of P apart);
 *   - the others stagger across the content phase, P 0.2 -> 0.7: each takes ITEM_SHARE of it, the starts spread
 *     evenly, so the last one lands exactly at 0.7. `data-span="a,b"` on a group squeezes its items into that part
 *     of the content phase (0..1), leaving the rest to the section's own scrub (steps: its first body). The page glides across that phase, so they come in during the
 *     glide, driven by the scroll position (smoothed by the shared follower), and unwind when the reader goes back.
 * - "clock": plays once on the clock when its section is on screen (the hero's load entrance): item i starts at
 *   data-delay + i x data-stagger ms (defaults 0 / 60) and takes data-duration ms (400), ease-out.
 *
 * - view (the narrow page, `initReveal(root, {view: true})`): no track; each item follows its own top through the
 *   viewport (v4 brief): it reveals while its top travels from VIEW_START to VIEW_END of the viewport height, items on
 *   one row of a group start VIEW_STEP of the viewport apart (at most VIEW_CAP steps), so a row staggers in. One way:
 *   an item stays in once revealed. Anything in view at load is in at once; an item the page cannot scroll far enough
 *   for finishes at the page end. "clock" groups play when their section is on screen.
 *
 * Inside an item: `[data-lamp]` waits and switches on when the item completes (lamp.ts); `[data-count]` runs the
 * speed counter once when the item reaches 60 %; a `.beam` / `[data-draw]` item draws instead of fading.
 * Nested elements inherit the item's --p (a beam inside a row draws with the row).
 * Settled / reduced motion: nothing runs, --p is unset (= 1), lamps on.
 */
type Mode = "track" | "clock";
interface Item {
  el: HTMLElement;
  /** rank inside its group (clock stagger) */
  i: number;
  main: boolean;
  /** item window in P: [a, b] */
  a: number;
  b: number;
  v: number;
  written: number;
  lamps: HTMLElement[];
  lampsOn: boolean | null;
  counts: HTMLElement[];
  counted: boolean;
  /** view mode: its top and the scroll window [sa, sb] of its reveal (page px), measured on layout; the highest target so far */
  top: number;
  sa: number;
  sb: number;
  peak: number;
}
interface Group {
  el: HTMLElement;
  key: string;
  mode: Mode;
  items: Item[];
  clockStart: number | null;
  stagger: number;
  duration: number;
  delay: number;
}

const DONE = 0.999;
/** P between two main items */
const MAIN_STEP = 0.03;

let groups: Group[] = [];
let fresh = true;

function itemsOf(g: HTMLElement): HTMLElement[] {
  const marked = [...g.querySelectorAll<HTMLElement>("[data-i]")].filter((el) => el.parentElement?.closest("[data-reveal]") === g);
  if (marked.length === 0) return [...g.children].filter((c): c is HTMLElement => c instanceof HTMLElement);
  return marked
    .map((el, dom) => ({ el, dom, n: Number(el.dataset.i) }))
    .sort((a, b) => (a.n === b.n || Number.isNaN(a.n) || Number.isNaN(b.n) ? a.dom - b.dom : a.n - b.n))
    .map((x) => x.el);
}

function scan(root: ParentNode) {
  const next: Group[] = [];
  for (const el of root.querySelectorAll<HTMLElement>("[data-reveal]")) {
    const box = el.closest<HTMLElement>(".slot__box");
    if (!box) continue;
    const items = itemsOf(el).map((it, rank): Item => {
      it.dataset.rv = "";
      const mine = (sel: string) => [...(it.matches(sel) ? [it] : []), ...it.querySelectorAll<HTMLElement>(sel)].filter((x) => x.closest("[data-rv]") === it);
      const lamps = mine("[data-lamp]");
      for (const l of lamps) l.dataset.lampWait = "";
      return { el: it, i: rank, main: it.hasAttribute("data-main"), a: 0, b: 1, v: 0, written: -1, lamps, lampsOn: null, counts: mine("[data-count]"), counted: false, top: 0, sa: 0, sb: 1, peak: 0 };
    });
    next.push({
      el,
      key: box.dataset.box ?? "",
      mode: el.dataset.reveal === "clock" ? "clock" : "track",
      items,
      clockStart: null,
      stagger: Number(el.dataset.stagger ?? 60),
      duration: Number(el.dataset.duration ?? 400),
      delay: Number(el.dataset.delay ?? 0),
    });
  }
  // page order
  groups = next.sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  // track windows, per section
  const bySection = new Map<string, Item[]>();
  const spanOf = new Map<Item, [number, number]>();
  for (const g of groups) {
    if (g.mode !== "track") continue;
    bySection.set(g.key, [...(bySection.get(g.key) ?? []), ...g.items]);
    const [a, b] = (g.el.dataset.span ?? "0,1").split(",").map(Number);
    for (const it of g.items) spanOf.set(it, [a ?? 0, b ?? 1]);
  }
  for (const seq of bySection.values()) {
    if (!seq.some((it) => it.main) && seq[0]) seq[0].main = true;
    const main = seq.filter((it) => it.main);
    const rest = seq.filter((it) => !it.main);
    main.forEach((it, k) => {
      it.a = Math.min(ENTER_END - 0.04, MAIN_FROM + k * MAIN_STEP);
      it.b = ENTER_END;
    });
    const d = rest.length > 1 ? ITEM_SHARE : 1;
    rest.forEach((it, j) => {
      const s = rest.length > 1 ? (j / (rest.length - 1)) * (1 - d) : 0;
      // content-local window [s, s + d]; stored in content units (contentOf(P))
      const [a, b] = spanOf.get(it) ?? [0, 1];
      it.a = a + (b - a) * s;
      it.b = a + (b - a) * (s + d);
    });
  }
}

function write(it: Item, v: number) {
  if (Math.abs(v - it.written) < 0.0005 && !(v === 1 && it.written !== 1) && !(v === 0 && it.written !== 0)) return;
  it.written = v;
  it.el.style.setProperty("--p", v === 1 ? "1" : v.toFixed(4));
}

function targetOf(it: Item, p: number): number {
  if (it.main) return easeReveal(clamp01((p - it.a) / (it.b - it.a)));
  return easeReveal(clamp01((contentOf(p) - it.a) / (it.b - it.a)));
}

/** view mode (v4 brief): an item reveals while its top travels from VIEW_START to VIEW_END of the viewport height */
export const VIEW_START = 0.92;
export const VIEW_END = 0.55;
/** items on one row of a group start this share of the viewport height apart, at most VIEW_CAP steps */
export const VIEW_STEP = 0.035;
export const VIEW_CAP = 8;
/** tops closer than this (px) are one row */
const ROW_PX = 8;

/** follow a target (smoothed, or at once on the first frame), then lamps and counts; true while it moves */
function advance(it: Item, target: number, f: Frame): boolean {
  let moving = false;
  if (fresh) {
    it.v = target;
    if (target >= 0.6) it.counted = true; // shown at once at load: no count
  } else {
    it.v += (target - it.v) * follow(f.dt);
    if (Math.abs(target - it.v) < 0.001) it.v = target;
    else moving = true;
  }
  settle(it);
  return moving;
}

function settle(it: Item) {
  write(it, it.v);
  const on = it.v >= DONE;
  if (it.lamps.length && on !== it.lampsOn) {
    it.lampsOn = on;
    for (const l of it.lamps) lampOn(l, on);
  }
  if (!it.counted && it.v >= 0.6) {
    it.counted = true;
    for (const c of it.counts) void speedCounter(c).play();
  }
}

/** clock groups: item i at delay + i x stagger, on the clock once started */
function clock(g: Group, f: Frame): boolean {
  let moving = false;
  for (const it of g.items) {
    it.v = g.clockStart === null ? 0 : easeOutCubic((f.now - g.clockStart - g.delay - it.i * g.stagger) / g.duration);
    if (it.v < 1 && g.clockStart !== null) moving = true;
    settle(it);
  }
  return moving;
}

function update(f: Frame): boolean {
  const span = new Map(f.spans.map((s) => [s.key, s]));
  let moving = false;
  for (const g of groups) {
    const s = span.get(g.key);
    if (!s) continue;
    const p = progressOf(s, f.y);
    if (g.mode === "clock") {
      if (g.clockStart === null && p > 0 && p < 1) g.clockStart = f.now;
      if (clock(g, f)) moving = true;
      continue;
    }
    for (const it of g.items) if (advance(it, targetOf(it, p), f)) moving = true;
  }
  fresh = false;
  return moving;
}

/** view mode: each item's scroll window from its top (page px), the row stagger and the page end */
function measureView() {
  const y = window.scrollY;
  const vh = window.innerHeight;
  const end = Math.max(0, document.documentElement.scrollHeight - vh);
  for (const g of groups) {
    let rowTop = Number.NaN;
    let rank = 0;
    for (const it of g.items) {
      // the item's own reveal offset (16 px down while hidden) is not part of where it sits
      const top = it.el.getBoundingClientRect().top + y - (it.el.matches("[data-rv]") ? (1 - it.v) * 16 : 0);
      if (Math.abs(top - rowTop) <= ROW_PX) rank++;
      else {
        rowTop = top;
        rank = 0;
      }
      const delay = Math.min(rank, VIEW_CAP) * VIEW_STEP * vh;
      let sa = top - VIEW_START * vh + delay;
      let sb = top - VIEW_END * vh + delay;
      if (sb > end) {
        sa -= sb - end;
        sb = end;
      }
      it.top = top;
      it.sa = sa;
      it.sb = Math.max(sa + 1, sb);
    }
  }
}

function updateView(f: Frame): boolean {
  let moving = false;
  const vh = f.fit.vh;
  for (const g of groups) {
    if (g.mode === "clock") {
      const s = f.spans.find((x) => x.key === g.key);
      if (g.clockStart === null && s && s.top < f.y + vh && s.bottom > f.y) g.clockStart = f.now;
      if (clock(g, f)) moving = true;
      continue;
    }
    for (const it of g.items) {
      // in view at load: in at once; then one way (the highest target so far)
      it.peak = Math.max(it.peak, fresh && it.top < f.y + vh ? 1 : easeReveal(clamp01((f.y - it.sa) / (it.sb - it.sa))));
      if (advance(it, it.peak, f)) moving = true;
    }
  }
  fresh = false;
  return moving;
}

/**
 * Live page (main.ts): scan every group under root and run them on the shared loop: by the sections' P (tracks), or
 * by each item's own place in the viewport (`view`: the narrow page).
 */
export function initReveal(root: ParentNode = document, opts: { view?: boolean } = {}): () => void {
  fresh = true;
  scan(root);
  if (!opts.view) return onFrame(update);
  measureView();
  const offLayout = timeline.onLayout(measureView);
  const offFrame = onFrame(updateView);
  return () => {
    offLayout();
    offFrame();
  };
}
