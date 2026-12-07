# coderefinery.dev v4 · implementation brief

Design: `/Users/matheusale/workspaces/ub-mode/designs/coderefinery-identity.pen` (Pen MCP tools only; never Read/Grep a .pen).
Frame `NWno5` ("7. Change route") is the page; `Y8aaGd`, `mvBRM`, `Xag6y`, `cYBhH` are the steps keyframes 01, 03, 04, 05
(step 02 is inside the page frame).

## Reference PNGs (2×, exported with the hero shader turned off so they can be pixel-compared)

| key | png (this folder) | design size | notes |
|---|---|---|---|
| hero | qXwBG.png | 1440 × 778 | issuer bar (68) + spec strip (74) + hero (636); ground coke (the shader is drawn by the page canvas, not the section) |
| inspection | vz6cC.png | 1440 × 758 | ground fslab #191210 |
| answer | lwPZm.png | 1440 × 989 | |
| steps / 02 | v7WZra.png | 1440 × 709 | step 02 "measure" active |
| steps / 01 | Y8aaGd.png | 1440 × 805 | |
| steps / 03 | mvBRM.png | 1440 × 705 | |
| steps / 04 | Xag6y.png | 1440 × 787 | |
| steps / 05 | cYBhH.png | 1440 × 803 | |
| impact | O0jJT.png | 1440 × 900 | contains today's S6 (field, chip, footprints, shares) with a new left column |
| setup | aM08f.png | 1440 × 721 | |
| legacy | qecUi.png | 1440 × 589 | ground fslab |
| release | vsae3.png | 1440 × 333 | |

Exact CSS: `/Users/matheusale/workspaces/ub-mode/designs/reference/v4-reference.html` (whole page, shader off) and
`/Users/matheusale/workspaces/ub-mode/designs/reference/v4-steps-keyframes.html`. Pen exports content-box on stroked frames:
build with border-box. Search by `data-pencil-name` (e.g. "Incoming Inspection", "Answer Map", "Stepper Tabs").

## Specs (read all of them)

`specs/u4TJIK.png` overview + page model · `specs/qlRal.png` motion system · `specs/Q8GK0x.png` tokens + components ·
`specs/QHCCz.png` one block per section · `specs/f0wSd.png` steps pin + keyframes · `specs/us68S.png` shader journey storyboard.
Shader poses (uniform sets per section/state, from the storyboard cards): `poses.json`.
Shader: `/Users/matheusale/workspaces/ub-mode/designs/shaders/molten-metal.glsl` (owner's file; do not edit it — copy it into web/).

## The essentials

- Page: one 1440-wide flow of sections at natural height: hero, inspection, answer, steps, impact, setup, legacy, release.
  Fit by width only: scale = min(1.5, vw/1440). No horizontal scroll at any width. Retire s0 s1 l0–l5 cli s6 s7 s8 s9a s9b s11
  (s6's implementation is reused inside impact).
- Removed: section zoom/blur exit, section scroll snap (kept only inside steps), the left progress line, the S6→S7 camera roll.
- Motion presets (shared, in src/motion): reveal (scroll-driven, reversible, staggered: opacity 0→1, translateY 16→0, window
  element-top 92%→55% of the viewport, item i offset i×3.5% vh, cap 8, ease cubic-bezier(.2,.7,.2,1), smoothed), beam (scaleX
  draw of the molten 3 px line), count (existing speedCounter, only at a figure's home), lamp (status pills switch on last; glow
  only on FAIL and STOP), draw (bordered boxes: border then ground), swap (steps body change), proximity (existing; install
  boxes and step tabs). Anything in view at load is shown at once; every entrance finishes by 45% into the viewport.
- Forge background: one fixed full-viewport WebGL canvas behind all sections running the shader; poses per section
  (arrive / read), hero forge tied to the hero's scroll progress, steps re-melt and re-forge per step with Damascus layers
  growing, block steps aside item by item as reveals play, release = hero pose + 360°. Spin only advances with scroll.
  Auto Spin 0. Draw only while something moves. Half resolution. Reduced motion / settled / no WebGL: no canvas; the
  section grounds render as in the PNGs.
- Content: copy text exactly from the design. Every number must come from the design, which the owner provided. Known
  open content issues (do NOT change them, just keep them easy to change in one copy module per section): hero headline
  typo, step 01 diff figures, impact stage 2 time, legacy stats repeat impact, setup flags, docs link, no footer.

## Rules for everyone

- Nothing installed or written outside the repo; no /tmp. npm cache `/Users/matheusale/workspaces/ub-mode/.local/npm-cache`.
- Never put a variable in rm -rf / rm -r (literal paths only). Never git commit. Never edit skills or CLAUDE.md.
- When refactoring, remove the dead code you leave behind.
