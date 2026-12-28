# coderefinery web (v5)

Vite + TypeScript, no UI framework. The v5 home page: Pen frame `b1n0n` "v5 · website" (sections `oOAl9`, `HaVA0`,
`riZAD`, `tX9eP`, `xWPqD`, `Kyuhw`, `unJ5z`, `iJBc0`, `Mv8UZ`) and the walkthrough keyframes `gCiLa` (assay) and `F5hJj` (refine).
Brief, reference PNGs (1440 x 900, exported at 2x) and manifest: `tests/visual/design/` (README.md, `manifest.json`);
shader poses: `src/gl/poses.json` (the source). The spec panel is `HsLYC` ("Spec v5 · sections, scroll and forge"). Exact CSS: the Pen
export (`Export([...], "html-css", path)` through the Pen MCP tools; never read the .pen file directly).
Brand contract: `../docs/branding.md` (DL-031 the motion system, DL-032 the two-track scroll model, DL-034 the type).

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

The page is the sections' blocks in this order: **hero, why, habits, walkthrough, gate, time, setup, trust, close**
(`src/sections/index.ts`). Each block is one 1440 x 900 stage (the grid: 80 px margins, a 760 px text column at
x 80-840, the free column at x 920-1360; the forge rests in whatever the section leaves clean). The live page runs two tracks,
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
| 0.7 -> 0.9 | hold | nothing moves (default one viewport). The walkthrough scrubs its three beats here |
| 0.9 -> 1 | leave | the box fades out and rises `LEAVE_RISE` 24 px while the next stage slides in over it (the next section's 0 is this one's 0.9); past 1 the stage is hidden |

The hero starts at 0.7 (scroll 0: content in after its load entrance) and has **no hold**: the first wheel down from
the top glides straight to the why section's 0.7, and a wheel up from there glides home (`glide.ts` `crossing()`). The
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
- Beat snap (the walkthrough's hold): CSS proximity snap trapped small wheel steps (every notch snapped back to the
  same point), so there is no CSS scroll snap anywhere: when the reader's scroll inside a hold with `hold.snap` points
  settles (`SNAP_IDLE_MS`), a short glide (`SNAP_MS`) goes to the next point in the direction of the last move. Each
  gesture moves one beat; never back.
- `glideStats` `{started, cancelled, landed, snaps, lastKey, lastDir}` and `glideActive()` for tests.

**How a section declares its hold content**: by default the hold is one viewport where the section rests. A section
that scrubs across it declares `hold: { length: (v) => px, snap?: [hold progress...] }` in its SectionDef and reads
its P with `onTrack(key, fn)` (`track.ts`; `holdOf(P)` / `contentOf(P)` from `tracks.ts`):

```ts
hold: { length: (v) => 3 * 0.8 * v.vh, snap: [1 / 6, 3 / 6, 5 / 6] },   // walkthrough: 3 beats x 0.8 vh
mount(root, opts) {
  ...
  if (opts.settled) return;                        // no track: render the final / stacked state
  return onTrack("time", (p) => render(p));         // p = the section's P, unsmoothed
}
```

- walkthrough (`walkthrough/stage.ts`): the label, h2 and rail are main items (they arrive while the stage enters);
  beat 1 (h3, command, sentence, reviewer line, output, caption) is scrubbed in across the content phase, its output
  lines lighting at the end; the hold (3 x 0.8 vh, one snap point per beat) drives the active beat (4 % hysteresis):
  the rail follows, the beat's text and output swap in place (out 180 ms, -8 px; then the items, 40 ms apart; then
  the output lines one by one: assay's fix lines after a pause, refine's zero-kill test dims). `setBeatPose(k)` moves
  the forge. The rail is a tablist: a click glides to the beat's snap point, the arrow keys / Home / End switch at
  once (roving tabindex).
- time: its reveal group is squeezed into the first 55 % of the content phase (`data-span`); over the rest (the glide)
  this change's bar shrinks from the full run's 560 px (389.5 s) to 6 px (4.1 s), its label counting down; reversible.
- habits (Pen riZAD, `habits.ts`, copy in `habits/copy.ts`): no scrub of its own. The label and h2 are main items (they
  arrive while the stage enters); the lead and the three habit columns stagger in during the glide; the 73% (Martian
  Mono in slag, no glow, unlike why's hot figures) runs the speed counter as its habit lands. The liquid rests top
  right, above the habit row. Narrow: one column, the habits stacked under the lead, each under its hairline.

**Shared loop** (`loop.ts`): `onBeforeFrame` (the glide writes the scroll position), then `onFrame(fn)` functions get
`{now, dt, y, scrolled, busy, fit, spans}`; return `true` for another frame. The forge is an ambient participant (keeps
the loop alive, not `busy`). `follow(dt)` is the shared smoothing step (SMOOTH_TAU 0.09 s).

### Track 1 · shader (src/page/forge, see below)

Always animated; one rest pose per section, scrubbed by the scroll across each hand-over (the eruption), clocked
between the walkthrough's beats. See "Forge background" below.

### Settled

`?settled=1`, prefers-reduced-motion, or no WebGL: no tracks, no stage, no glide, no canvas; every section in flow at
its design height x S in its final state, solid grounds (exactly the frames). The walkthrough shows its three beats
stacked, one 900 px stage each, every rail an index. `?forge=0`: the tracks without the shader (behaviour tests that
are not about the shader use it).

## Narrow mode (phones, tablets: below 1024 px)

`src/page/mode.ts`: below `NARROW_BELOW` = 1024 px of window width (`matchMedia`, scrollbar included) the page is
**narrow**: `html[data-narrow]`, every section in flow at the viewport width and its own content height (no 1440 box,
no scale), in the same order. At 1024 and above nothing changes (the wide page, its tests and baselines).

Why 1024: the wide fit draws 14 px body copy at 14 x 1024 / 1440 = 9.96 px and 11 px labels at 7.8 px there; below it
the type drops further (390 px: 3.8 px, the problem this mode solves). 1024 itself stays wide because the shell test
pins the scaled page at 1024 (`shell.test.ts`). At 1024-1280 the wide page is small (10-12 px body copy): raising the
breakpoint to 1280 would be one constant, but the 1024 / 1280 shell tests would then need a narrow variant (owner's call).

- **Layout**: CSS only, from the desktop design (same tokens, fonts, colours, components), under `html[data-narrow]`
  at the end of `components.css` (the shared grid: `.grid` becomes one column, the free column follows the text
  column, the forge area is hidden) and of each section's own file. `page.css` has the shared gutter `--gutter-n`,
  section padding `--pad-n`, the type role tokens at their phone floors, `text-wrap: balance` on headings. Figures stack
  (two side by side from 600 px, sized by their container), the time columns stack, the bars span the column. Reading
  copy >= 14 px, labels / small >= 12 px, touch targets >= 44 px (nav and footer links, buttons, the install command,
  source links, rail steps). Terminals keep their columns and scroll sideways inside their box (`data-scroller`),
  never the page; commands wrap.
- **Sections** that render differently get `MountOpts.narrow`: **walkthrough** (`walkthrough/narrow.ts`): label and h2,
  the rail as an index (a tap scrolls to the beat), then the three beats stacked, each under its own mark (the rail
  step drawn active) with its output under its text; live, the beat whose mark passed half the viewport is the active
  one (rail, `data-active`, `setBeatPose`). **time**: the bars' own way through the viewport drives the shrink (t 0
  when their top is at 85 % of the viewport, 1 at 45 %), reversibly.
- **Live** (motion allowed + WebGL, or `?forge=0`): no stage, no glide, no snap, no hold. `initPage(slots, "narrow")`
  measures each section's span; its stops follow its top through the viewport (P 0 when the top is at
  `NARROW_ARRIVE` 60 % of the viewport, 0.7 at `NARROW_READ` 25 %, clamped to the page end) so the forge picks its
  states from the same timeline. The reveal runs in **view** mode (`initReveal(root, {view: true})`): each item reveals
  while its top travels from 92 % to 55 % of the viewport (v4 brief), items on one row stagger 3.5 % of the viewport
  apart (at most 8), one way (an item stays in), in view at load = in at once, the page end finishes the last ones;
  lamps and counts as on the wide page; the hero's clock group plays when its section is on screen (and its terminal
  types). The progress bar stays.
- **Settled** (`?settled=1`, reduced motion, no WebGL): the same narrow layout in its final state, no canvas, solid
  grounds, no reveal, no progress bar.
- **Forge** (`initForge({narrow: true})`): render scale capped at `NARROW_MAX_SCALE` 0.75 buffer px per CSS px (down
  to `NARROW_MIN_SCALE` 0.5 by the same cost probe), at most `NARROW_FPS` 30 draws a second scrolling or not, no frames
  in a hidden tab, the canvas `100lvh` tall (a mobile toolbar never resizes the buffer). Liquid only (`narrowPose` in
  `poses.ts`): a solid pose (u_form >= 0.7: assay, refine, gate onwards) becomes blobs at 0.5, so the block is never
  raymarched; the metal sinks to the bottom edge (u_blockY >= 1.12, u_blockH <= 0.3) and the lava's heat is parked off
  the bottom-right corner and kept dim (u_heat <= 0.3), because the copy covers the whole width of a phone. The poses
  blend across each hand-over, but the narrow forge never erupts. Tested with the luminance ceilings over the whole
  viewport (mobile.test.ts).
- **Crossing the breakpoint** rebuilds the page in place, without a reload (`main.ts` `boot` / its teardown: every
  init returns its dispose, sections re-mount), and keeps the reader at the same section (wide -> narrow: its top;
  narrow -> wide: its 0.7).
- Tests: `tests/visual/mobile.test.ts` (360 / 390 / 768, live and settled; overflow at 320-820; the walkthrough, the
  time bars, the forge, the rebuild) and regression baselines at 390 in `tests/visual/__baselines__/mobile/` (settled,
  the first 1600 px of each section; rewritten by `UPDATE_BASELINES=1`, created when missing).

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
3. Keep copy in one module per section (`src/sections/<key>/copy.ts`), exactly the frame text. Link targets shared by
   several sections (repo, docs, the README's CI section, benchmarks) live once in `src/sections/links.ts`.
4. Iterate: `npm run dev`, open `/frame.html?section=<key>&state=<state>`; run the design test and read
   `web/.visual/<node>.diff.png` (red = mismatch), `<node>.actual.png`, `report.txt`.
5. Mark a frame done: set its node to `"done"` in `tests/visual/status.json`, run `npm run test:visual:update` to
   write `tests/visual/__baselines__/<section>-<state>.png`, then `npm run test:visual`. A dense frame that cannot
   reach the default threshold gets a per-node override in `tests/visual/thresholds.json` `design.frames` (measured
   value + a small margin, with a reason); never raise the default. States with no Pen frame go in `status.json`
   `regressionOnly` as `"section/state"`: regression baseline only, review the PNG by eye.
6. Never edit another section's files, its `status.json` entries or baselines.

## Shared pieces (src/components, src/styles/components.css)

- Type roles as classes (`.t-display`, `.t-h2`, `.t-h3`, `.t-lead`, `.t-body`, `.t-code`, `.t-label`, `.t-note`,
  `.t-small`), each `font: var(--t-<role>)` plus its default colour (`tokens.css`; v5 adds `--t-term` 14/21 for terminal
  lines and `--t-bar` 12/14 for the bar labels). Ligatures are off in every Geist Mono / Martian Mono text
  (`font-variant-ligatures: none`, so `>=` and `->` read literally where the Pen draws one glyph); the Bitter headings
  and the logo keep theirs.
- The grid: `.sec` (1440 x 900), `.grid` (80 margins, 72 / 64 top / bottom, 80 gutter), `.col-text` (760, 28 px rhythm;
  22 in the walkthrough), `.col-free` and `.col-free__forge` (the clean area).
- v5 roles in `tokens.css` (the locked palette stays as it is): `--hair` #24262B (hairlines), `--term` #0E0F12
  (terminal / command box fill), `--fail` #FF5A4E, `--fail-glow`, `--pass` #7EE0A1, `--bar` #3A3D45.
- `SiteBar` (the hero's nav, the close's footer), `PrimaryButton` / `QuietCommand` / `Actions` (`action.ts`: the
  button is a lamp; the command copies on click), `Terminal` + `typeLines` (`terminal.ts`: lines are lamps; the hero's
  types once), `Figure` (hairline, Martian 56 figure with the speed counter, desc, source; hot = slag + glow), `Rail`
  (three steps; tablist or index), `SourceLink`, `Logo`.
- Matching Pen: Blink rounds font ascent / descent to whole px and Pen does not, so label, code, body, small and h2
  text moves down 1 px (figures 0.5 px) by a transform; Pen's 1 px strokes take no layout and sit centred on a box
  edge, so hairlines are pseudo-elements moved half a px by a transform, and boxed outlines are a pair of 0.5 px box
  shadows (outside + inset) (`outline-offset` and absolute offsets snap to whole px).

## Motion presets (src/motion)

Every preset reads one custom property, `--p` (0..1), written by the shared loop. Unset it is 1: frame.html, the
settled page and reduced motion show every end state with no code path of their own. CSS: `src/styles/motion.css`.

### reveal (`reveal.ts`)

Mark a group with `data-reveal`; its items are the descendants with `data-i` (ordered by the number) or, if none,
its element children in DOM order. Items get `data-rv` and `--p` -> opacity 0 -> 1, translateY 16 -> 0 px (via the
`translate` property, so your own `transform` still works).

- Track mode (default): the section's items (all its track groups, page order) form one sequence driven by its P:
  main items (`data-main`, or the first item when none is marked) show over P `MAIN_FROM` -> 0.2 (while the section
  enters); the others stagger across the content phase P 0.2 -> 0.7, each taking `ITEM_SHARE` 30 % of it, so the
  last lands exactly at 0.7. `data-span="a,b"` squeezes a group into part of the content phase. Fully reversible. At
  load everything matches P at once (no count either).
- `data-reveal="clock"`: plays once when its section is on screen (the hero's load entrance): item i starts at
  `data-delay + i x data-stagger` ms, takes `data-duration` ms, ease-out.
- Terminal lines are items of their section's group right after the terminal box (`data-i` = box + a fraction), so
  the rows play in order (gate, setup).
- View mode (narrow page): see "Narrow mode".

### lamp (`lamp.ts`)

`data-lamp="pass|fail|cta|line|hot"` on the element that carries the colour; paint with `var(--lamp-c)`. Inside a
reveal item it waits (ash 30 %) and switches on when the item completes (120 ms; off 80 ms when scrolled back).
Outside an item, or settled, it is on: the on state is the design frame. A FAIL lamp flares (a transient text-shadow,
gone in settled frames). `data-lamp-own` lamps are switched by their section (the hero's CTA, after the terminal has
typed). Every switch dispatches a bubbling `lamp` event: the gate's floor steps down 290 -> 288 on it, and the forge's
light sweeps the block when the gate's FAIL lamp lands.

### count, proximity

`speedCounter(el).play()` (`speed-counter.ts`): inside a reveal item use `data-count` (the figures). `initProximity`
(`proximity.ts`): `data-proximity="primary|secondary"` on the primary buttons and the install commands.

### hold (`src/page/track.ts`)

See "How a section declares its hold content" above. `getTrack(key)` reads a section's current P.

## Forge background (src/page/forge, Pen spec HsLYC)

One fixed full-viewport WebGL1 canvas (`canvas.forge-canvas[data-forge]`, z-index 0, pointer-events none) behind
`#page` (z-index 1), running the owner's shader unchanged. Live page only: settled, reduced motion, no WebGL or a
lost context -> no canvas and the section grounds stay solid (exactly the PNGs).

- One source: `scripts/sync-forge.mjs` copies `designs/shaders/molten-metal.glsl` -> `src/gl/molten-metal.glsl` (Vite plugin in `vite.config.ts`: every dev start / build,
  and on change while the dev server runs; or `npm run sync:forge`). Never edit the copy. The poses are edited in `src/gl/poses.json` directly.
- `canvas.ts`: compiles the shader, sets every annotated uniform from the pose, plus `u_res`, `u_time`, `u_mouse`.
  Backing store = CSS size x the render scale (resolution.ts), at most 2880 wide.
- `poses.ts`: `pose(name)` = base + the named overrides; `restPoses(key)` (the walkthrough: its three beats);
  `eruptionOf(from, to)` and `MID` from poses.json `transition`; `mix(a, b, t)`; `narrowPose`.
- `states.ts`, track 1, scrubbed by the scroll (constants in `tracks.ts`):
  - **Rest**: every section's pose rests at u_scale 0.72, heat 0.8, spread 0.9, with the heat centre and the metal in
    its clean area (poses.json). Hero, why, habits and the walkthrough's measure are liquid; the block forms at assay
    (Damascus starts), shines at refine (light 1.8, Damascus full, width 0.42), then takes each section's shape: gate
    forward and lit (right half), time a flat bar in furnace steel (low right), setup a brick (low left), trust a wide
    plate (low right), close the bookend (the hero's framing, right of centre, turning once).
    The habits pose (2026-12-25) rests at spread 0.9 with its liquid high and small (u_blockY 0.1, u_blockH 0.24,
    heat centre 0.8 / 0.06): the blobs hang well below u_blockY and roam, so a bigger or lower pose drifts over the
    third habit column.
    walkthrough.measure's heat centre moved to 0.93 / 0.18 the same day (its metal unchanged): its veins ran along the text
    column's right edge and flaked the luminance ceiling (up to 0.49).
  - **The eruption**: inside the hand-over window (the leaving section's P 0.9 -> 1 plus the next one's 0 -> 0.2: one
    viewport of scroll, the next section's enter phase) the pose blends from one rest to the next (ease-in-out in the
    window's progress t) and e(t) rises ease-in-out to 1 at t 0.5 (the leaving section's 1) and falls back:
    u_scale = rest + (peak - rest) e, u_heat -> 1, u_spread -> 1.4, and the heat centre follows a curve from the old
    clean area through `MID` (0.5, 0.6) to the new one. Peak 1.7 for the major hand-overs (hero -> why, habits ->
    walkthrough, walkthrough -> gate, trust -> close), 1.2 for the others (why -> habits among them). Going up mirrors it. No eruption between the
    walkthrough's beats: `setBeatPose(k)` switches on a clock at rest scale (`BEAT_MS` 400, `BEAT_FORM_MS` 900 when the
    block forms or melts).
  - **Settle**: what is drawn follows the scrubbed target with a time constant of `SETTLE_MS` / 3 (`SETTLE_MS` 900),
    so a wheel notch or a jump never snaps the metal and it settles about 900 ms after the scroll stops.
  - **Spin**: each rest's absolute spin is its pose's own plus `SPIN_ARRIVE` 120 per section boundary (+`SPIN_BEAT` 25
    per beat); the close rounds up to the hero's framing plus at least one whole turn (the bookend's 360° turn).
  - Time: u_time runs while the tab is visible, every frame while something moves, `IDLE_FPS` 30 otherwise. Text Shade
    >= 0.5; Auto Spin 0.
- `life.ts`, on top of the scrubbed value: the canvas fade-in (`CANVAS_FADE_MS` 1200: the hero's blobs fade in);
  breathing while idle (spin ±4°, tilt ±2.5°, float ±0.006, light ±18°, periods 7.3-17.1 s; its weight fades in over
  600 ms once settled and out over 200 ms when things move); moods for the liquid states (the hero's slow sway, why's
  hot / cold metal that drifts, measure calm; never the lava); a +60° light sweep through every hand-over and beat
  switch; a glint when a rest lands and when refine lands (+0.4 light), a stronger one when the gate's FAIL lamp lands
  (+0.9, +90°); between solid poses the block softens (u_form dips to 0.9) and the Damascus twist swirls (+0.6).
- The lava stays dark behind the copy: tested with ground luminance ceilings (p95 < 0.16, max < 0.45) behind every
  text column at rest (forge.test.ts; habits twice: its text column and the habit row across both columns). The captions under the hero's and measure's terminals sit over lava veins; on
  the live page they carry a coke text halo (coke on coke in the frames).
- `resolution.ts`, the render scale (buffer px per CSS px): starts at 1, between `MIN_SCALE` 0.8 and
  min(devicePixelRatio, 1.5); every 15th draw is timed, the median of 5 probes against `BUDGET_MS` 10.
- `forgeStats` `{running, draws, width, height, state, erupt, scale, cost, moving, settled, breath, offsets, u,
  transition}` for tests and perf checks (`state` = the target: a section, `walkthrough.<beat>`, or `from>to` inside
  a hand-over; `erupt` = e; `settled` = what is drawn has reached the scrubbed value; `u` = the drawn uniforms;
  `transition` = a log of the running hand-over / beat switch: frames, lowest form, highest breathing, twist, scale).

## URL contract and states

`/frame.html?section=<key>&state=<state>` renders one section at 1440 x its design height (`heights[state]`),
settled (no motion, `html[data-settled]` kills animations / transitions, no pin, no canvas), waits for
`document.fonts.ready`, then sets `document.documentElement.dataset.ready = "1"` (`"error"` + `data-error` if the
key / state is unknown or mount throws). Keys and states, in page order:

| key | states | design height | Pen node(s) |
|---|---|---|---|
| hero | final | 900 | oOAl9 |
| why | final | 900 | HaVA0 |
| habits | final | 900 | riZAD |
| walkthrough | measure assay refine | 900 | tX9eP gCiLa F5hJj |
| gate | final | 900 | xWPqD |
| time | final | 900 | Kyuhw |
| setup | final | 900 | unJ5z |
| trust | final | 900 | iJBc0 |
| close | final | 900 | Mv8UZ |

Every ground is coke.

`/` is the full page (`?settled=1` for the settled one).

## Visual tests (tests/visual)

Vitest in node + Playwright called directly (a pristine page at an exact viewport and DPR, loaded by URL). Chromium:
headless, `--font-render-hinting=none --disable-lcd-text --disable-font-subpixel-positioning
--force-color-profile=srgb --disable-gpu`, deviceScaleFactor 2, reduced motion, fonts self-hosted. Output:
`web/.visual/` (git-ignored).

- Manifest: `tests/visual/design/manifest.json` (node, section, state, title, png, width 1440, height 900). Status
  per node in `status.json` (`todo` / `done`; all eleven are done).
- `design.test.ts`: frame.html at 1440 x height, compared with the Pen PNG: transparent exports composited over
  coke; Pen rounds half px up, so the PNG may be up to 2 device px taller (cropped / padded; more fails). pixelmatch
  0.1, includeAA false. `todo` frames are reported, never fail; `done` frames must satisfy ratio <= max (default
  0.5 %, per-node override in `thresholds.json`) and ratio <= 0.5 x the blank ratio (an empty frame in the ground
  colour must never pass).
- `regression.test.ts`: `done` frames (and `regressionOnly` states) vs their own baseline, pixelmatch 0.02 with AA,
  max 0.02 %.
- `shell.test.ts`: settled page at 1024 / 1280 / 1440 / 1920 / 2560 wide: no horizontal overflow, flow order, each
  slot starts where the previous ends, block width = min(vw, 2160), height = design x S (the walkthrough stacked:
  2700), no stage / canvas; live page at 1440x900 / 1440x700 / 1280x577 / 1920x900: every stage whole and centred.
- `forge.test.ts`: live page (motion allowed, SwiftShader WebGL): one fixed canvas behind `#page`, backing store =
  CSS size x the adaptive scale, keeps drawing while idle, transparent grounds, no console errors; the rests; the
  eruption (1.7 / 1.2 at the peak, heat 1, spread 1.4, the heat centre through MID, back to 0.72); no eruption between
  beats; breathing, the re-form, the narrative, the luminance ceilings; reduced motion has no canvas.
- `tracks.test.ts`: the two tracks: stage geometry and phase lengths, P -> phase per section, main items in the
  enter phase, the hero's first wheel, the glide (lands at 0.7 with every item in and lamps on; cancelled by a wheel
  the other way, a new gesture, a key; a fling is absorbed; up mirrors; no glide on jumps, focus moves or restore),
  the walkthrough's three beats and beat snap in its hold, the shader state following the scroll, reduced motion.
- `top.test.ts` (hero, why, habits, the page head) / `walkthrough.test.ts` / `bottom.test.ts` (gate, time, setup, trust,
  close): copy and behaviour per section (the hero's load entrance, reveal by P, the beats, the rail and its keys,
  the ratchet, the bars, the copy button).

## History

- v4 (pen `NWno5`, sections hero, inspection, answer, steps, impact, setup, legacy, release) was replaced by v5 on
  2026-12-24; the v4 source, tests and public files are backed up in `../.local/backup/web-pre-v5-2026-12-24/`.
- Kept from v4: the page shell and the two tracks, the glide (and the hero rule), reveal / lamp / count / proximity,
  the forge's canvas, render scale and life layer, the narrow mode, the pixel-test workflow. Fonts: self-hosted
  variable files (`scripts/fetch-fonts.mjs`); Martian Mono pinned to `font-stretch: 112.5%` (the width Pen renders).
