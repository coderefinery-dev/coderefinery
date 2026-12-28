---
version: 1
updated: 2026-11-11
status: draft
source: interview
intent:
  purpose: "in 30 seconds a lead recognises the review/CI pain, sees its cause (agent tests that assert nothing), grasps measure once → assay → refine → gate the PR, believes one sourced number, and reaches the CI workflow (install beside it)"
  audience: "primary: tech lead / staff engineer who owns review and CI for a team using AI agents; secondary: the developer whose agent writes the code and tests"
  feel: [tech, industrial, evidential]                 # DL-014
  never:                                               # DL-020
    - "generic devtool look: centred hero, feature-card grid, logo wall, gradient blobs"
    - "glow as decoration: molten or glow on anything that is not a live signal"
    - "unsourced claims: a number without source and date, an illustration not labelled 'example'"
  references:
    - {name: "V2·D lit spec sheet (designs/coderefinery-identity.pen, node gE09T)", take: "type|color|density", note: "the approved style tile"}
  tiebreak: personality                                # DL-019
  priority_screen: "home page"
  story: "industry pains first (sourced), then the solution that closes each gap; concise"   # DL-004
register:
  tone: serious
  density: airy                                        # DL-015
  temperature: "cool ground, hot signal"
  motion: expressive                                   # DL-016
color:
  seed: {hex: "#FF6A1A", locked: true}                 # molten
  palette_locked: {coke: "#0B0C0E", slab: "#131417", seam: "#26282E", ash: "#8B8F99", chalk: "#ECEDEF", molten: "#FF6A1A", ember: "#FFB020", ingot: "#3DDC84", slag: "#FF4D4D", link: "#5CB2FF"}
  roles: {ground: coke, panel: slab, rule: seam, support_text: ash, text: chalk, live_signal_and_action: molten, warn_and_duplicate: ember, pass: ingot, fail: slag, link: link}
  glow: "outer glow only on live signals: lamps, the hot figure, primary action, focused input, verdicts (FAIL/PASS), the gate step"   # DL-010
  semantic: {success: ingot, warning: ember, danger: slag, info: link}
  contrast: {standard: "WCAG2.2-AA", extra: []}
  modes: [dark]
type:
  display: "Bitter 700"                                # DL-034, titles and headings (slab)
  body: "Geist Mono"                                   # DL-034, text, labels, code and commands
  note: "Geist"                                        # DL-034, support: notes, context, sources, captions, quotes
  numbers: "Martian Mono"                              # DL-011, every figure, stat, score (kept in DL-034)
  scale: "see Typography: roles"                       # DL-034
  weights: {display: [600, 700], body: [400, 500], note: [400, 500], numbers: [400, 500]}
shape:
  radius: 0
  borders_vs_fills: "hairline rules (seam, 1 px) over fills; no cards or boxed panels; fills only for the command box and inputs"
motion:
  personality: "lit instrument: scroll is the timeline; four set pieces play fully"   # DL-016
  set_pieces: [gate run, floor steps up, pipeline lights up, only the change runs]  # DL-017
  tempo: 1.0
  expressiveness: high
  presets:                                             # DL-021..023
    speed_counter: "figures that matter (hero stats, the hot figure, gate tallies, 370.3 s → 2.7 s): each digit races to its value at its own speed with sideways motion blur; separators, signs and units never move; plays once on entry; reduced motion shows the final value"
    proximity_glow: "interactive elements only: a molten arc on the border follows the pointer's angle; intensity rises with proximity (starts ~120 px out, full at the edge); a slight magnetic pull toward the pointer (≤ 6 px); keyboard focus shows the full arc; touch: no effect, focus/pressed states only"
    floor_line: "a single hairline across the bottom of the hero draws in left to right and dips once; S7 pays it off when the same line climbs in steps"
voice:
  register: "engineer's report: plain, declarative, sourced"   # DL-018
  say: "A pull request is judged against main, not against perfection."
  never_say: "Supercharge your code quality with AI-powered insights!"
  person: "second person for the reader (you, your team); the tool is named, never 'we'"
  language: en
system:
  stack: "Vite + TypeScript, no framework (web/)"
  design_medium: pencil
  tokens_source: "web/src/styles/tokens.css (type roles --t-*, fonts --f-*)"
  components_source: "web/src/components, web/src/sections, web/src/styles"
  naming: "metallurgy names for tokens (coke, slab, seam, ash, chalk, molten, ember, ingot, slag)"
constraints:
  - "name: coderefinery"
  - "palette locked (DL-001)"
  - "content source: docs/product-direction.md (§8 glossary words, §10 story, §12 numbers only)"
  - "no invented numbers, names or ids; illustrations labelled 'example'; draft copy labelled until approved"
assumptions:
  - {field: color.modes, value: dark, reversible: true, risk: low}
  - {field: voice.person, value: "you; never 'we'", reversible: true, risk: low}
  - {field: shape, value: "radius 0, hairlines over fills (read from V2·D)", reversible: true, risk: low}
  - {field: register.temperature, value: "cool ground, hot signal", reversible: true, risk: low}
open_questions:
  - {question: "type scale (sizes per role, phone floors)", impact: "set when the first page layout is drawn"}
---

# coderefinery brand

## Overview
coderefinery is a refinery for code quality: measure the tests once, assay the code, refine the
tests, and judge each pull request against main rather than against perfection. The site opens on
the industry's pains, sourced, first for the lead who owns review and CI and then for the developer
whose agent writes the tests, and shows how coderefinery closes each gap. It should feel tech,
industrial and evidential: a lit spec sheet, where every claim carries its proof.

## Color
The palette is kept (DL-001). The ground is coke; structure is drawn with seam hairlines; text is
chalk, with ash for support. Molten is reserved for what is live: the action to take, the reading
that matters, the lamp beside a live label. Ember, ingot and slag are verdicts (warn, pass, fail) and
always come with a word or a mark, never color alone. Glow is information: it lights only live
signals, never headings, borders or backgrounds (DL-010, DL-020).

## Typography
Three voices plus figures (DL-034): Bitter, a heavy slab, for every heading; Geist Mono for the
reading text, labels, code and commands; Geist for support content (notes, context lines,
sources, captions, quotes); Martian Mono stays on every number. The logo keeps Azeret Mono.

Roles (desktop px · line height; phones keep the floors in brackets):

| role | face | size / leading | use |
|---|---|---|---|
| display | Bitter 700 | 68 / 1.05 (40) | the hero headline |
| h2 | Bitter 700 | 44 / 1.1 (30) | section titles |
| h3 | Bitter 600 | 28 / 1.2 (22) | row, step and panel titles |
| h4 | Bitter 600 | 20 / 1.3 (18) | small titles inside panels |
| figure-xl | Martian Mono 400 | 56 / 1 (40) | headline stats |
| figure | Martian Mono 400 | 28 / 1.1 (22) | figures in rows and tables |
| lead | Geist Mono 400 | 18 / 1.6 (16) | the first paragraph of a section |
| body | Geist Mono 400 | 16 / 1.6 (15) | reading text, at most 72 characters a line |
| label | Geist Mono 500 | 13 / 1.4 (12) | tabs, keys, tags, chips, table heads |
| code | Geist Mono 400 | 16 / 1.5 (14) | commands, terminal output, ids |
| note | Geist 400 | 16 / 1.55 (15) | context lines, notes, in ash |
| small | Geist 400 or 500 | 13 / 1.5 (12) | sources, captions, quotes, meta |

## Layout & density
Airy throughout (DL-015): one idea per screen, proof shown a little at a time, one reading or one
output block per view. The structure is a ruled datasheet: hairline rules, section codes (A1, B2…),
a title block, no cards and no rounded corners.

## Components
From the V2·D tile: label row (section code + label + optional live lamp), stat reading (number,
label, linked source), primary action (molten fill, glow), quiet action (chalk outline), disabled,
command box with copy, input (focus: molten 2 px + glow; error: slag 1 px + message), gate block
(example output), finding row (id, description, pill with lamp), pipeline step, title block.

## Motion thesis
Scroll is the timeline, as on today's site, and four set pieces play fully (DL-017): the gate run,
the floor stepping up, the pipeline lighting stage by stage, and only the changed code running
(flask, 2.7 s against 370.3 s). Glow arriving on a signal is the main motion idea: things switch on
rather than slide in. Reduced motion shows every end state at once.

## Voice
An engineer's report: plain, declarative, sourced. Says: "A pull request is judged against main, not
against perfection." Never: "Supercharge your code quality with AI-powered insights!" No hype words,
no exclamation marks; every number carries its source and date; examples say "example".

## Do / Don't
- Do put the source and date under every figure; do label illustrations "example".
- Do let molten mark one live thing per view.
- Don't glow anything that isn't a live signal.
- Don't use a centred hero, a feature-card grid, a logo wall or gradient blobs.
- Don't invent names, ids or numbers; use the product direction's own.

## Decision log

| id | date | layer | decision | rejected alternatives | owner's reason | reopen when |
|---|---|---|---|---|---|---|
| DL-001 | 2026-11-11 | skin | keep the name coderefinery and the existing palette | new palette | continuity | — |
| DL-002 | 2026-11-11 | skin | headings Slabo, everything else Victor Mono (superseded by DL-009, DL-011, DL-012) | Azeret Mono / Geist / Geist Mono | tech + industrial feel | — |
| DL-003 | 2026-11-11 | structure | rework the whole site from docs/product-direction.md | incremental update of the current site | new product direction | — |
| DL-004 | 2026-11-11 | structure | story opens with the industry's pains (sourced: designs/reports/Developer pains with AI code quality.md), then coderefinery closes each gap; concise | opening on the product or the CLI | owner | — |
| DL-005 | 2026-11-11 | structure | audience order: lead first (review and CI pain), then developer (agent tests); primary CTA is the CI workflow, install beside it | developer-first; one shared pain | owner | adoption data says individuals install first |
| DL-006 | 2026-11-11 | skin | anti-references: cyberpunk neon, steampunk grunge, Vercel-style minimal (withdrawn by DL-007) | — | owner | — |
| DL-007 | 2026-11-11 | skin | DL-006 withdrawn; explore neon, rust and minimal as variants first | — | owner | — |
| DL-008 | 2026-11-11 | skin | round 1 style tiles: neon, rust, minimal (deleted by DL-013) | — | — | — |
| DL-009 | 2026-11-11 | skin | code and commands in Courier Prime; numbers in Syne Mono (numbers superseded by DL-011) | Victor Mono for all | owner | — |
| DL-010 | 2026-11-11 | skin | direction: neon × minimal, "lit spec sheet": minimal structure, glow only on live signals | pure neon, rust, pure minimal | owner | — |
| DL-011 | 2026-11-11 | skin | numbers in Martian Mono | Syne Mono | owner | — |
| DL-012 | 2026-11-11 | skin | titles in Chakra Petch 600 | Slabo 27px, Zilla Slab, Big Shoulders, Barlow Condensed, Saira Stencil One, Oxanium | owner | — |
| DL-013 | 2026-11-11 | skin | approved tile: V2·D (pen node gE09T); all other iteration boards deleted | V2·A neon, V2·B rust, V2·C minimal; Fable minimal / neon / neon × minimal; Sonnet minimal / neon | owner | — |
| DL-014 | 2026-11-11 | voice | third feel-word: evidential | precise, uncompromising, calm | owner | — |
| DL-015 | 2026-11-11 | structure | airy throughout, one idea per screen; proof a little at a time | dense panels + airy story; dense throughout | owner | page length becomes a scanning problem for leads |
| DL-016 | 2026-11-11 | motion | scroll-driven, plus fully animated set pieces | restrained, signals only | owner | — |
| DL-017 | 2026-11-11 | motion | four set pieces: gate run (example), floor steps up, pipeline lights up, only the change runs | fewer set pieces | owner picked all four | build cost or attention fatigue shows in review |
| DL-018 | 2026-11-11 | voice | engineer's report: plain, declarative, sourced | dry wit; gate verdict | owner | — |
| DL-019 | 2026-11-11 | structure | tie-breaker: personality (accessibility floor still applies) | clarity; speed | owner | — |
| DL-020 | 2026-11-11 | structure | rejection criteria: generic devtool look, glow as decoration, unsourced claims | motion that blocks reading (not selected) | owner | — |
| DL-021 | 2026-11-11 | motion | speed counter on figures that matter (inspired by Aceternity "speed counter", rebuilt, not installed) | odometer roll; plain count-up | owner | — |
| DL-022 | 2026-11-11 | motion | proximity glow + magnet on interactive elements (inspired by Aceternity "glowing effect", rebuilt, not installed); molten single-color arc, never multicolor | multicolor gradient glow; glow on non-interactive cards | owner | — |
| DL-023 | 2026-11-11 | motion | hero floor line: a hairline draws in and dips once, seeding the S7 ratchet motif | — | owner liked it | — |
| DL-024 | 2026-11-11 | structure | no section kickers (no "§00 · the gap" labels on the page); the headline carries the section's idea | numbered kickers per section | owner | — |
| DL-025 | 2026-11-11 | skin | logo = the 00 · Cover wordmark (code chalk + refinery molten + block cursor, Azeret Mono 700), a reusable "Logo" component in the pen file; the logo keeps its own face, separate from the type roles | wordmark set in Chakra Petch | owner | — |
| DL-027 | 2026-11-11 | structure | S10 (in depth) removed from the home page; /tests and /math are dropped with no links and no redirects for now (owner, 2026-11-11); old-site boards removed from the pen file (backup: designs/backup/coderefinery-identity-2026-11-11-pre-cleanup.pen) | S10 tabs (CRAP · dry · mutation · test elimination) | owner | the in-depth material needs a home again |
| DL-035 | 2026-12-25 | structure | pen board holds only the live site: logo, logo mark cr█ (favicon, avatar), the brand tile, the v5 page b1n0n with its walkthrough keyframes, and Spec v5. Removed: the v4 page, its keyframes and Spec v4 panels, the shader storyboard, the type study, storyboard v5, the layout storyboard and the logo explorations; backup designs/backup/coderefinery-identity-2026-12-25-pre-cleanup.pen | keep the process frames on the board | owner: remove the old experiments and organize the current site | a process frame is needed again (restore it from the backup) |
| DL-034 | 2026-12-20 | skin | type: Bitter (slab) headings, Geist Mono text, Geist for support content, Martian Mono kept for figures; Chakra Petch, Victor Mono and Courier Prime retired; one role scale (Typography: roles) | A · Zilla Slab + IBM Plex Mono + IBM Plex Sans; B · Roboto Slab + JetBrains Mono + Inter (pen: Type study v5) | owner: the page looked confusing and hard to read; wanted a slab for headings, a mono for text and a sans for support | reading still feels hard at body size, or Bitter feels too bookish beside the forge |
| DL-033 | 2026-12-20 | structure | pen board cleaned: only the live design stays (brand tile, logo, effects reference, v4 page NWno5, step keyframes, Spec v4 panels, forge storyboard us68S); the v1 S0/S1/S6/S7/S8/S9/S11 frames and specs, the light plates L0–L5, section map v3 and the old hero forge keyframes were deleted. Their PNG exports in designs/exports/ and designs/exports/rework/ stay; the frames are in designs/backup/coderefinery-identity-2026-12-20-pre-cleanup.pen | keep the discarded frames on the board | owner: clean up the old and discarded designs | an old frame is needed again (restore it from the backup) |
| DL-032 | 2026-12-05 | motion | two tracks driven by scroll (constants in web/src/page/tracks.ts). Content: every section is a full-viewport stage pinned over its runway (block scaled to min(width scale, vh / design height), centred); its progress P runs enter 0–20 % (slides in, headline shows) → content 20–70 % (crossing 20 % auto-scrolls to 70 % in ~1 s, the reveal stagger is mapped on it, so items come in during the glide) → hold 70–90 % (nothing moves; steps and impact scrub their story here) → leave 90–100 % (fade + rise 24 px while the next stage slides over); up mirrors (70 % → 20 %); the glide cancels on any input and never runs on load, focus moves or code jumps; no CSS scroll snap (steps snaps one step per gesture inside its hold). Shader: always animated (30 fps idle), moves between states (arrive at a section's 0 %, read at its 70 %, steps per step) on clocked, interruptible transitions; spin accumulates per state; adaptive render scale under a per-draw budget. Supersedes the scroll-window reveal and the continuous shader blend of DL-031 | scroll-window reveal; shader blended continuously with scroll; CSS proximity snap | owner: reading should land in clear states, the shader should feel alive | the glide feels forced on trackpads or the shader budget costs too much battery |
| DL-031 | 2026-12-05 | structure + motion | v4 page (pen NWno5 + step keyframes): nine sections in one 1440 flow at natural heights, fit by width only; the zoom exit, section snap, left progress line and camera roll are dropped; one shared motion system: scroll-driven staggered `reveal`, `beam` (the molten line, recurring: hero underline, step tabs, impact floor, release rule), `count` only at a figure's home, `lamp` for verdicts, `draw` for bordered boxes, `swap` inside the pinned steps block; specs in pen panels 'Spec v4 · 1–5' | per-section bespoke motion; screen-by-screen sections | owner: keep scroll-driven, staggered entrances; motion was inconsistent | — |
| DL-030 | 2026-11-29 | structure | light version: the pinned stepper is replaced by six ordinary sections (intro + five static plates: complexity, duplicates, footprints, mutants, kills; pen frames L0–L5, spec YKJc8) that scroll normally; motion budget is one entrance fade per plate and the speed counter on readings; the floor line becomes a vertical progress line on the left with a lamp per plate; each plate has a lead sentence and a bridge to the next (supersedes the stepper parts of DL-016, DL-017, DL-026, DL-029) | the animated bottom-up stepper | owner: too long to implement and refine | — |
| DL-029 | 2026-11-12 | structure | stepper retold bottom-up with five concept steps (complexity, duplicates, footprints, mutants, kills) on a new measured example (web/data/stepper-example.json); the gate leaves the stepper (to return in a refreshed S7); a commands section after the stepper maps the five onto measure, assay, refine and recalls S1's readings in words; S1 loses its command tags; playback is hybrid (scroll between beats, clock inside a beat); storyboard: pen node sdIVZ | steps named after commands; gate as last step; commands as a sixth step | owner | — |
| DL-028 | 2026-11-11 | structure | the new site in web/ replaces site/ once v0.2.0 is tagged; sections are full-bleed with the 1440×900 stage centered and scaled to fit; section changes zoom past the outgoing section (slide + scale + blur); the floor line is continuous from S0 to S7 | fixed 1440 left-aligned page | owner | — |
| DL-026 | 2026-11-11 | structure | stepper (S2 → S5) macro layout: B · pair column: rail + neon tube on top, artifact (camera) on the left two thirds, fixed pair column on the right (question, caption, real output line, log of readings so far, skip); phones fall back to A (console below) | A console below; C callout at the focus | owner | — |
