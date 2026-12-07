# coderefinery web (v4)

Vite + TypeScript, no UI framework. The v4 home page (pen frame `NWno5` + steps keyframes). Brief, reference PNGs,
spec panels and shader poses: `../designs/exports/v4/` (README.md, `specs/*.png`, `poses.json`, `manifest.json`).
Exact CSS: `../designs/reference/v4-reference.html` and `v4-steps-keyframes.html` (search by `data-pencil-name`).
Brand contract: `../docs/branding.md` (DL-031 is this motion system, DL-032 the two-track scroll model).

## Run

```sh
cd web
export npm_config_cache=$(git rev-parse --show-toplevel)/.local/npm-cache   # nothing outside the repo
npm run dev                  # http://localhost:5180 (strictPort): full page + /frame.html
npm run build                # tsc --noEmit && vite build
npm run test:visual          # all visual tests (design, regression, shell, forge, tracks, sections)
npm run test:visual:update   # rewrite baselines of "done" frames (regression only; UPDATE_BASELINES=1 on mobile.test.ts rewrites the 390 ones)
npm run sync:forge           # copy the shader + poses from designs/ (the dev server and build do it too)
```

Playwright's Chromium lives in `../.local/ms-playwright` (the config sets `PLAYWRIGHT_BROWSERS_PATH`). Tests start
their own Vite server on `VISUAL_PORT` (default 5181), so `npm run dev` on 5180 can keep running.

## Page model (src/page): two tracks

The page is the sections' blocks in this order: **hero, inspection, answer, steps, impact, setup, legacy, release**
(`src/sections/index.ts`). Each block is 1440 px wide at its natural design height. The live page runs two tracks,
both driven by scroll; every constant lives in **`src/page/tracks.ts`** (documented there).

### Track 2 · content (shell.ts, track.ts, glide.ts)

Every section is a full-viewport **stage** pinned over its own runway:

```
[data-section-root=<key>].slot     runway + one viewport high; overlaps the next slot by one viewport
  .slot__stage                     position sticky, top 0, height = the viewport, the section ground
    .slot__box[data-box=<key>]     the 1440-wide block: scale(s), s = min(S, vh / design height), centred
```

`S = min(1.5, vw / 1440)` (`fit.ts`). Each section's progress **P** runs 0 -> 1 over its runway, piecewise linear in
scroll; the slot carries `data-phase` and `data-p`:

| P | phase | what happens |
|---|---|---|
| 0 -> 0.2 | enter | the stage slides in (its top travels from the viewport bottom to the top: one viewport of scroll = 20 % of the span, so the span is `SPAN_MULT` 5 viewports); the main items (the headline) show from `MAIN_FROM` 0.06 |
| 0.2 -> 0.7 | content | crossing 0.2 going down **glides** to 0.7; the reveal stagger is mapped on this phase, so the items come in during the glide, driven by the scroll position. At 0.7 everything is in |
| 0.7 -> 0.9 | hold | nothing moves (default one viewport). steps / impact scrub their own story here |
| 0.9 -> 1 | leave | the box fades out and rises `LEAVE_RISE` 24 px while the next stage slides in over it (the next section's 0 is this one's 0.9); past 1 the stage is hidden |

The hero starts at 0.7 (scroll 0: content in after its load entrance), so the first wheel moves into its hold. The
page ends at the last section's 0.9. Timeline (`timeline.ts`): per section `top`, `bottom`, `block`, `scale`,
`stops` (scroll y of P 0 / 0.2 / 0.7 / 0.9 / 1), `hold` (px), `snaps`; `progressOf(span, y)`, `trackP` / `trackY` /
`phaseOf` / `contentOf` / `holdOf` in `tracks.ts`. Measured on resize / fonts / ResizeObserver only; a re-measure keeps
the reader at the same section and P.

**The glide** (`glide.ts`, custom rAF writing scrollTop; `AUTO_MS` 1000, ease-in-out):
- Down: a crossing of a section's 0.2 glides to its 0.7. Up: a crossing of 0.7 upward glides back to 0.2 (items
  unwind); crossing 0.2 upward is plain scroll.
- Only crossings the reader made (wheel / touch / scroll keys within `INPUT_FRESH_MS`); never after a focus move
  (`FOCUS_QUIET_MS`), a scrollbar drag, `scrollTo` from code, or a restore.
- Never fights the reader: a wheel the other way, a new wheel gesture (after a `WHEEL_GAP_MS` 200 ms pause), touch,
  any key, a pointer press or a resize cancels it at once. The wheel stream that started it (a fling's momentum) is
  absorbed (`preventDefault`) until it pauses (after the landing for at most `ABSORB_AFTER_MS` 500 ms, so a reader
  who keeps rolling moves on), so it lands as one glide.
- Load: the browser's scroll restoration is off; the reader's section + P is kept in sessionStorage and restored to
  the nearest of 0.2 / 0.7 when it was inside a content phase. No glide at load.
- Step snap (steps' hold): CSS proximity snap trapped small wheel steps (every notch snapped back to the same step),
  so there is no CSS scroll snap anywhere: when the reader's scroll inside a hold with `hold.snap` points settles
  (`SNAP_IDLE_MS`), a short glide (`SNAP_MS`) goes to the next point in the direction of the last move. Each gesture
  moves one step; never back.
- `glideStats` `{started, cancelled, landed, snaps, lastKey, lastDir}` and `glideActive()` for tests.

**How a section declares its hold content**: by default the hold is one viewport where the section rests. A section
that scrubs across it declares `hold: { length: (v) => px, snap?: [hold progress...] }` in its SectionDef and reads
its P with `onTrack(key, fn)` (`track.ts`; `holdOf(P)` / `contentOf(P)` from `tracks.ts`):

```ts
hold: { length: (v) => 5 * 0.8 * v.vh, snap: [0.1, 0.3, 0.5, 0.7, 0.9] },   // steps: 5 steps x 0.8 vh
mount(root, opts) {
  ...
  if (opts.settled) return;                        // no track: render the final / stacked state
  return onTrack("impact", (p) => render(fromTrack(p)));   // p = the section's P, unsmoothed
}
```

- steps: title / note / tabs reveal in the first 45 % of the content phase (`data-span="0,0.45"`), step 01's body
  is scrubbed in over the rest (lamps at 0.7); the hold (5 x 0.8 vh) drives the active step (4 % hysteresis, clock
  swap) and the tab beam.
- impact: title, lede, StageList, chip, caption reveal in the first 60 % of the content phase, the field floods in
  after them (k1 at 0.7); the hold (3 x 0.8 vh) scrubs k1 -> k2 -> final (`fromTrack` in `impact/model.ts`).

**Shared loop** (`loop.ts`): `onBeforeFrame` (the glide writes the scroll position), then `onFrame(fn)` functions get
`{now, dt, y, scrolled, busy, fit, spans}`; return `true` for another frame. The forge is an ambient participant (keeps
the loop alive, not `busy`). `follow(dt)` is the shared smoothing step (SMOOTH_TAU 0.09 s).

### Track 1 · shader (src/page/forge, see below)

Always animated; it moves between **states** at the scroll points (a section's 0 -> its arrive pose, its 0.7 -> its
read pose), not continuously with scroll.

### Settled

`?settled=1`, prefers-reduced-motion, or no WebGL: no tracks, no stage, no glide, no canvas; every section in flow at
its design height x S in its final state, solid grounds (exactly the frames). `?forge=0`: the tracks without the
shader (behaviour tests that are not about the shader use it).

## Narrow mode (phones, tablets: below 1024 px)

`src/page/mode.ts`: below `NARROW_BELOW` = 1024 px of window width (`matchMedia`, scrollbar included) the page is
**narrow**: `html[data-narrow]`, every section in flow at the viewport width and its own content height (no 1440 box,
no scale), in the same order. At 1024 and above nothing changes (the wide page, its tests and baselines).

Why 1024: the wide fit draws 14 px body copy at 14 x 1024 / 1440 = 9.96 px and 11 px labels at 7.8 px there; below it
the type drops further (390 px: 3.8 px, the problem this mode solves). 1024 itself stays wide because the shell test
pins the scaled page at 1024 (`shell.test.ts`). At 1024-1280 the wide page is small (10-12 px body copy): raising the
breakpoint to 1280 would be one constant, but the 1024 / 1280 shell tests would then need a narrow variant (owner's call).

- **Layout**: CSS only, from the desktop design (same tokens, fonts, colours, components), under `html[data-narrow]`
  at the end of each section's and component's own file (`page.css` has the shared gutter `--gutter-n`, section padding
  `--pad-n`, headline sizes `--h1-n` / `--h2-n`, `text-wrap: balance` on headings). One column on phones, two where it
  helps on tablets (`@media (min-width: 600px | 720px)` inside the narrow rules: inspection's readings, answer's rows,
  setup's levels, legacy's stats / record steps, finding rows). Body copy >= 14 px, labels >= 12 px, touch targets
  >= 44 px (nav links, source links, copy buttons, tabs). Horizontal scrollers carry `data-scroller` (steps' tab
  rail, code panel bodies, setup's suites table below 672 px): they scroll inside their box, never the page.
- **Sections** that render differently get `MountOpts.narrow`: hero / inspection / answer skip their fixed height
  (inspection's lead is one paragraph), **steps** (`steps/narrow.ts`): title + note, one tab rail (a horizontal
  scroller, an index: a tap scrolls to the step), then the five steps stacked, each under its own step mark (the active
  tab's look); live, the step whose mark passed half the viewport is the active one (rail, `data-active`,
  `setStepPose`). **impact**: one column (title, lede, StageList, chip, the figure, caption, shares, floor); the figure
  is the stage's own field + footprints window (`FIG`, 572 x 470 design px) scaled to the column (`--fig-k`,
  `data-clip`); live, the story k1 -> k2 -> final is driven by the figure's own way through the viewport (t 0 when its
  top is at 90 % of the viewport, 1 when its middle is at 30 %; `fromView` in `impact/model.ts`), reversibly.
- **Live** (motion allowed + WebGL, or `?forge=0`): no stage, no glide, no snap, no hold. `initPage(slots, "narrow")`
  measures each section's span; its stops follow its top through the viewport (P 0 when the top is at
  `NARROW_ARRIVE` 60 % of the viewport, 0.7 at `NARROW_READ` 25 %, clamped to the page end) so the forge picks its
  states from the same timeline. The reveal runs in **view** mode (`initReveal(root, {view: true})`): each item reveals
  while its top travels from 92 % to 55 % of the viewport (v4 brief), items on one row stagger 3.5 % of the viewport
  apart (at most 8), one way (an item stays in), in view at load = in at once, the page end finishes the last ones;
  lamps and counts as on the wide page; the hero's clock group plays when its section is on screen. The progress bar
  stays.
- **Settled** (`?settled=1`, reduced motion, no WebGL): the same narrow layout in its final state, no canvas, solid
  grounds, no reveal, no progress bar.
- **Forge** (`initForge({narrow: true})`): render scale capped at `NARROW_MAX_SCALE` 0.75 buffer px per CSS px (down
  to `NARROW_MIN_SCALE` 0.5 by the same cost probe), at most `NARROW_FPS` 30 draws a second scrolling or not, no frames
  in a hidden tab, the canvas `100lvh` tall (a mobile toolbar never resizes the buffer). Liquid only (`narrowPose` in
  `poses.ts`): a solid pose (u_form >= 0.7: steps 03-05, impact onwards) becomes blobs at 0.5, so the block is never
  raymarched; the metal sinks to the bottom edge (u_blockY >= 1.12, u_blockH <= 0.3) and the lava's heat is parked off
  the bottom-right corner and kept dim (u_heat <= 0.3), because the copy covers the whole width of a phone. Tested with
  forge.test.ts's luminance ceilings over the whole viewport.
- **Crossing the breakpoint** rebuilds the page in place, without a reload (`main.ts` `boot` / its teardown: every
  init returns its dispose, sections re-mount), and keeps the reader at the same section (wide -> narrow: its top;
  narrow -> wide: its 0.7).
- Tests: `tests/visual/mobile.test.ts` (360 / 390 / 768, live and settled; overflow at 320-820; steps, impact, the
  forge, the rebuild) and regression baselines at 390 in `tests/visual/__baselines__/mobile/` (settled, the first
  1600 px of each section; rewritten by `UPDATE_BASELINES=1`, created when missing).

## Section agent contract

You own exactly: `src/sections/<key>.ts`, `src/styles/sections/<key>.css` (namespace under `.sec-<key>`), optional
`src/sections/<key>/` for helpers / copy, your `status.json` entries and your baselines. Shared pieces change in
`components/`, `motion/`, `styles/`, `page/` only when several sections need it (ask the foundation owner).

1. `SectionDef`: `key`, `states`, `defaultState`, `heights` (design px per state: frame.html's viewport and the
   manifest use them), optional `hold`, `mount(root, {state, settled})`. Render into `root` (replace its content),
   1440 wide, the state's design height. Return a dispose function if you subscribe to anything.
2. The section root is `<section class="sec sec-<key>">` with the section's ground as `background`. On the live page
   `html[data-forge]` makes `.slot__box > .sec` transparent (the forge carries the ground); panels inside keep their
   fills. Never paint a full-section ground anywhere else.
3. Keep copy in one module per section (e.g. `src/sections/<key>/copy.ts`): known open content issues are listed in
   the v4 README and must stay easy to change.
4. Iterate: `npm run dev`, open `/frame.html?section=<key>&state=<state>`; run the design test and read
   `web/.visual/<node>.diff.png` (red = mismatch), `<node>.actual.png`, `report.txt`.
5. Mark a frame done: set its node to `"done"` in `tests/visual/status.json`, run `npm run test:visual:update` to
   write `tests/visual/__baselines__/<section>-<state>.png`, then `npm run test:visual`. A dense frame that cannot
   reach the default threshold gets a per-node override in `tests/visual/thresholds.json` `design.frames` (measured
   value + a small margin, with a reason); never raise the default. States with no Pen frame (impact k1 / k2) go in
   `status.json` `regressionOnly` as `"impact/k1"`: regression baseline only, review the PNG by eye.
6. Never edit another section's files, its `status.json` entries or baselines.

## Motion presets (src/motion, spec qlRal)

Every preset reads one custom property, `--p` (0..1), written by the shared loop. Unset it is 1: frame.html, the
settled page and reduced motion show every end state with no code path of their own. CSS: `src/styles/motion.css`.

### reveal (`reveal.ts`)

Mark a group with `data-reveal`; its items are the descendants with `data-i` (ordered by the number) or, if none,
its element children in DOM order. Items get `data-rv` and `--p` -> opacity 0 -> 1, translateY 16 -> 0 px (via the
`translate` property, so your own `transform` still works).

```ts
// in mount(): reading order = item order
const head = h("div", { class: "ans__head", "data-reveal": "" },
  h("h2", { "data-i": "0" }, "Review can't keep up."),
  h("h2", { "data-i": "1", class: "ans__molten" }, "Measurement can."),
  h("p", { "data-i": "2" }, copy.body),
);
const rows = h("ol", { "data-reveal": "" }, ...copy.rows.map((r) =>
  h("li", {},                                   // each <li> is an item (no data-i: children in DOM order)
    h("span", { "data-count": "" }, r.figure),   // speed counter, plays once at 60 % of the row's reveal
    Beam({ tone: "ash", width: 64 }),            // draws with the row (inherits its --p)
    h("span", { "data-lamp": "fail" }, "FAIL"),  // switches on when the row has fully revealed
  )));
```

- Track mode (default): the section's items (all its track groups, page order) form one sequence driven by its P:
  main items (`data-main`, or the first item when none is marked) show over P `MAIN_FROM` -> 0.2 (while the section
  enters); the others stagger across the content phase P 0.2 -> 0.7, each taking `ITEM_SHARE` 30 % of it, so the
  last lands exactly at 0.7. `data-span="a,b"` squeezes a group into part of the content phase. Curve
  cubic-bezier(.2,.7,.2,1), smoothed by the follower; fully reversible. At load everything matches P at once (no
  count either).
- `data-reveal="clock"`: plays once when its section is on screen (the hero's load entrance): item i starts at
  `data-delay + i x data-stagger` ms (0 / 60), takes `data-duration` ms (400), ease-out.
- Code panels: their lines are items of the section group right after the panel header (`data-i` = i + 1 + a
  fraction), so they come in with the content phase.

### beam (`beam.ts`)

`Beam({tone?: "molten" | "ash" | "seam" | "ingot" | "ember" | "slag", width?, thickness?})` -> `<i class="beam">`
(molten 3 px; ash / seam 1 px), drawn with scaleX from the left. Scroll-driven: make it a reveal item or put it inside
one. Clock: `playBeam(el, {ms = 400, delay, from})` on the shared loop. Scrubbed: `setBeam(el, p)`.

### lamp (`lamp.ts`)

`data-lamp="pass|warn|fail|stop|neutral"` on the element that carries the colour; paint with `var(--lamp-c)` and
`box-shadow: var(--lamp-glow)` (glow only on fail and stop). Inside a reveal item it waits (ash 30 %) and switches on
when the item completes (120 ms; off 80 ms when scrolled back). Outside an item, or settled, it is on.
`lampOn(el, on)` switches lamps yourself (e.g. after a steps swap).

### draw (`draw.ts`)

`drawBox(el, {stroke?, width? (px), ground?})`: the border draws (SVG rect stroke-dashoffset, 0-60 % of `--p`), then
the ground fades in (40-100 %); never width / height. Give the box no CSS border (the SVG is the border, inside the
box). Make it a reveal item; put its content in a later item so the content comes after the border.

### count, proximity (existing)

`speedCounter(el).play()` (`speed-counter.ts`): only at a figure's home; inside a reveal item use `data-count`.
`initProximity(root)` (`proximity.ts`): elements opt in with `data-proximity="primary|secondary"` (the two install
boxes and the step tabs only); settled frames can show a fixed arc via `data-rest-angle` / `data-rest-intensity`.

### hold (`src/page/track.ts`)

See "How a section declares its hold content" above. `getTrack(key)` reads a section's current P.

## Forge background (src/page/forge, spec us68S)

One fixed full-viewport WebGL1 canvas (`canvas.forge-canvas[data-forge]`, z-index 0, pointer-events none) behind
`#page` (z-index 1), running the owner's shader unchanged. Live page only: settled, reduced motion, no WebGL or a
lost context -> no canvas and the section grounds stay solid (exactly the PNGs).

- One source: `scripts/sync-forge.mjs` copies `designs/shaders/molten-metal.glsl` -> `src/gl/molten-metal.glsl` and
  `designs/exports/v4/poses.json` -> `src/gl/poses.json` (Vite plugin in `vite.config.ts`: every dev start / build,
  and on change while the dev server runs; or `npm run sync:forge`). Never edit the copies.
- `canvas.ts`: compiles the shader, sets every annotated uniform from the pose, plus `u_res` (buffer px), `u_time`,
  `u_mouse` (pointer, bottom-left origin). Backing store = CSS size x the render scale (resolution.ts), at most 2880
  wide. Draws only when states.ts asks; otherwise the last frame stays.
- `poses.ts`: `pose(names, extra?)` = base + named overrides; `mix(a, b, t)`; colours as RGB.
- `states.ts`, the state machine (track 1). The section whose runway has started last picks the state:
  `<key>.arrive` before its 0.7, `<key>.read` from it. Hero: `hero.form` at load (u_form 0 -> the blobs over `FORM_MS`
  2.4 s on its own clock: lake -> floating molten blobs; the hero never forms the block), then `hero.read`. Steps: `steps.0k` from
  `setStepPose(k)`, and `steps.05.rest` `FLARE_HOLD_MS` after 05 arrived (the glow flare 1.4 rests at 1.0). Release:
  the bookend. A state change starts a clocked ease-in-out transition from the uniforms on screen: `ARRIVE_MS` 900 into
  another section, `READ_MS` 600 arrive -> read, `STEP_MS` 400 between steps (`STEP_FORM_MS` 900 when the step forms
  or melts the block); interruptible (a new target retargets).
- Narrative: hero, inspection and answer are liquid (`hero.blobs`, `liquid.inspection`, `liquid.answer`); steps 01-02
  blobs, 03 forms the block, 05 shines; impact onwards the block in its section's shape (poses.json `shapes`: u_blockW
  on arrive + read, u_blockH on read; release = the hero's width). The lava stays calm and dark behind copy (tested:
  ground luminance p95 / max ceilings behind inspection's grid, the hero's copy, answer's rows).
- `life.ts`, every amplitude / period / duration of the life layer on top of the states: the canvas fade-in
  (`CANVAS_FADE_MS` 1200); breathing while idle (spin ±4°, tilt ±2.5°, float ±0.006, light ±18°, periods 7.3-17.1 s,
  faded in over 600 ms after a landing, zero during transitions); moods for liquid states (u_form sway; inspection:
  jittery blobs that drift and a hot / cold cycle on the metal's glow, glow colour, light and form, never the lava);
  a +60° light sweep through every transition; a glint when a read pose lands (+0.4 light) and a stronger one at the
  gate (+0.9, +90°); between sections the block softens (u_form dips to 0.9 where the target is 1) and the Damascus
  twist swirls (+0.6).
- Spin: every state has an absolute spin accumulated along the page (+`SPIN_ARRIVE` 120 per section, +`SPIN_READ`
  30 per read, +`SPIN_STEP` 25 per step); release rounds up to the hero's spin plus whole turns. So the block turns
  forward with each state and backwards only on the way back. Text Shade >= 0.5; Auto Spin 0.
- Time: u_time runs while the tab is visible, every frame while something moves (scroll, glide, transition) and at
  `IDLE_FPS` 30 otherwise; no frames in a hidden tab.
- Poses per section in `poses.ts` `sectionPoses()` (arrive / read; inspection / impact / legacy carry u_steel
  #110B09; Damascus stays at the gate values after steps; sections without a card reuse section.arrive / .read),
  `stepPose(k)`, `heroForm(t)`.
- `resolution.ts`, the render scale (buffer px per CSS px): starts at 1, between `MIN_SCALE` 0.8 and
  min(devicePixelRatio, 1.5). Every 15th draw is timed (drain the GPU queue, draw, read one pixel back; `gl.finish()`
  returns early in Chrome); the median of 5 probes against `BUDGET_MS` 10: over -> down to the scale whose predicted
  cost fits (cost ~ k^2), under 75 % of the budget at the next step -> one step (0.1) up. The budget is per draw, so
  the same scale holds at 30 fps idle and while scrolling. The canvas is the CSS size x scale, rounded, upscaled with
  the browser's default smooth filtering (no `image-rendering` anywhere).
- API for the steps section: `setStepPose(k)` (k 1..5). Safe to call when the forge is off.
- `forgeStats` `{running, draws, width, height, state, scale, cost, moving, breath, offsets, u, transition}` for tests
  and perf checks (`state` = the current target state key, `cost` = the median probed draw ms, `u` = the last computed
  uniforms that life moves, `transition` = a log of the running transition: frames, lowest form, breathing seen,
  highest twist).

## URL contract and states

`/frame.html?section=<key>&state=<state>` renders one section at 1440 x its design height (`heights[state]`),
settled (no motion, `html[data-settled]` kills animations / transitions, no pin, no canvas), waits for
`document.fonts.ready`, then sets `document.documentElement.dataset.ready = "1"` (`"error"` + `data-error` if the
key / state is unknown or mount throws). Keys and states, in page order:

| key | states | design height | Pen node(s) | ground |
|---|---|---|---|---|
| hero | final | 778 | qXwBG | coke |
| inspection | final | 758 | vz6cC | fslab #191210 |
| answer | final | 989 | lwPZm | coke (transparent export) |
| steps | 01 02 03 04 05 | 805 709 705 787 803 | Y8aaGd v7WZra mvBRM Xag6y cYBhH | coke (02 transparent) |
| impact | k1 k2 final | 900 | O0jJT (final) | furnace #110B09 |
| setup | final | 721 | aM08f | coke (transparent export) |
| legacy | final | 589 | qecUi | fslab |
| release | final | 333 | vsae3 | coke (transparent export) |

`/` is the full page (`?settled=1` for the settled one).

## Visual tests (tests/visual)

Vitest in node + Playwright called directly (a pristine page at an exact viewport and DPR, loaded by URL). Chromium:
headless, `--font-render-hinting=none --disable-lcd-text --disable-font-subpixel-positioning
--force-color-profile=srgb --disable-gpu`, deviceScaleFactor 2, reduced motion, fonts self-hosted. Output:
`web/.visual/` (git-ignored).

- Manifest: `../designs/exports/v4/manifest.json` (node, section, state, title, png, width 1440, height = design
  height). Status per node in `status.json` (`todo` / `done`; all todo until each section lands).
- `design.test.ts`: frame.html at 1440 x height, compared with the Pen PNG: transparent exports composited over
  coke; Pen rounds half px up, so the PNG may be up to 2 device px taller (cropped / padded; more fails). pixelmatch
  0.1, includeAA false. `todo` frames are reported, never fail; `done` frames must satisfy ratio <= max (default
  0.5 %, per-node override in `thresholds.json`) and ratio <= 0.5 x the blank ratio (an empty frame in the ground
  colour must never pass).
- `regression.test.ts`: `done` frames (and `regressionOnly` states) vs their own baseline, pixelmatch 0.02 with AA,
  max 0.02 %.
- `shell.test.ts`: settled page at 1024 / 1280 / 1440 / 1920 / 2560 wide: no horizontal overflow, flow order, each
  slot starts where the previous ends, block width = min(vw, 2160), height = design x S, no stage / canvas; live page
  at 1440x900 / 1440x700 / 1280x577 / 1920x900: every stage whole and centred in its hold.
- `forge.test.ts`: live page (motion allowed, SwiftShader WebGL): one fixed canvas behind `#page`, backing store =
  CSS size x the adaptive scale, keeps drawing while idle, transparent grounds, no console errors; reduced motion has
  no canvas and solid grounds.
- `tracks.test.ts`: the two tracks: stage geometry and phase lengths, P -> phase per section, main items in the
  enter phase, the glide (lands at 0.7 with every item in and lamps on; cancelled by a wheel the other way, a new
  gesture, a key; a fling is absorbed; up mirrors; no glide on jumps, focus moves or restore), steps' five steps and
  step snap in its hold, the shader drawing while idle and switching state at the points, reduced motion.
- `top.test.ts` / `bottom.test.ts` / `steps.test.ts`: copy and behaviour per section (reveal by P, impact's hold
  scrub, steps' hold, tabs, keyboard).

## Reused from before v4

- `src/components/`: `Logo`, `CommandBox` (gains `variant=stamp` in hero / release), `Reading` (+ `Lamp` dot) for
  inspection. Shared component CSS in `src/styles/components.css`; tokens (with the v4 roles `--tint-molten`,
  `--tint-ingot`, `--code-symbol`, `--code-value`, `--level-integration`, `--level-e2e`) in `src/styles/tokens.css`.
- `src/sections/impact.ts` + `impact/{copy,model,footprints}.ts`: the old S6 (field, chip, footprints, shares)
  folded into the impact section, scrubbed by `onTrack("impact", ...)` across its hold; its left column is the StageList.
- Every stage is drawn at min(page scale, window height / design height), so a short window shrinks it instead of
  cutting it (`SectionSpan.scale` carries each section's own scale).
- `?forge=0` runs the live page without the forge canvas; behaviour tests that are not about the forge use it.
- `data/stepper-example.json`: the measured example (answer, steps).
- Martian Mono is the variable file pinned to `font-stretch: 112.5%` (the width Pen renders).
