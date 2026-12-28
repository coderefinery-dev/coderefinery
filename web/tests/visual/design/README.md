# v5 reference frames · coderefinery.dev

Pixel references for the v5 website build. They were exported from `designs/coderefinery-identity.pen`, from the frame **"v5 · website"** (`b1n0n`) and the two walkthrough keyframes next to it. Each PNG is one full-viewport stage, 1440×900 CSS px, exported at 2x (2880×1800). The ground is coke `#0B0C0E` with no forge. The site draws one page-wide forge shader behind every section, using `designs/shaders/molten-metal.glsl` with the poses in `web/src/gl/poses.json`. The per-section notes live in the Pen panel **"Spec v5 · sections, scroll and forge"** (`HsLYC`).

Copy approved by the owner on 2026-12-24 (storyboard v5, since removed from the board); each source URL is on its page.

## Sections (page order)

| # | section | node | png | state |
|---|---|---|---|---|
| 1 | hero | `oOAl9` | oOAl9.png | final |
| 2 | why | `HaVA0` | HaVA0.png | final |
| 3 | walkthrough | `tX9eP` | tX9eP.png | measure |
| 3 | walkthrough | `gCiLa` | gCiLa.png | assay (keyframe) |
| 3 | walkthrough | `F5hJj` | F5hJj.png | refine (keyframe) |
| 4 | gate | `xWPqD` | xWPqD.png | final |
| 5 | time (review and CI) | `Kyuhw` | Kyuhw.png | final |
| 6 | setup | `unJ5z` | unJ5z.png | final |
| 7 | trust | `iJBc0` | iJBc0.png | final |
| 8 | close | `Mv8UZ` | Mv8UZ.png | final |

## Grid

- The stage is 1440×900, with 80 px margins and an 80 px gutter.
- The **text column** is 760 px (x 80–840). The **free column** runs from x 920 to 1360.
- Proof (a terminal) sits bottom-aligned in the free column. The hero is the exception: its terminal sits at the top and the blobs sit below it.
- The forge rests in whatever area the section leaves clean, never under text.
- The why section mirrors the grid: the free column is on the left.
- Trust has one figure row that spans both columns, as a datasheet row.
- The gate keeps its ratchet in the text column, so the whole right column is clean for the block.

## Type roles

| role | face | size / leading |
|---|---|---|
| display (hero only) | Bitter 700 | 68 / 1.05 |
| h2 | Bitter 700 | 44 / 1.1 |
| h3 (walkthrough beats) | Bitter 600 | 28 / 1.2 |
| lead | Geist Mono 400 | 18 / 1.6 |
| body | Geist Mono 400 | 16 / 1.6 |
| code (commands) | Geist Mono 400 | 16 / 1.5 |
| terminal | Geist Mono 400 | 14 / 1.5 |
| label | Geist Mono 500 | 13 / 1.4 |
| note | Geist 400, ash `#8B8F99` | 16 / 1.55 |
| small (sources, captions, quote) | Geist 400 | 13 / 1.5 |
| figure | Martian Mono 400, letter-spacing −2 | 56 / 1 |
| bar label | Martian Mono 400 | 12 |
| logo | Azeret Mono 700 (component `CBoFa`) | 22 |

Turn ligatures off on the site (`font-variant-ligatures: none`). The Pen renders Geist Mono `>=` and `->` as single glyphs, so `>=` looks like `≥` in the frames. The text is the ASCII form.

## Components

- **Nav** (hero): the Logo, a spacer, and `docs` and `github` as labels. A seam hairline (`#24262B`) runs under it.
- **Primary button**: molten `#FF6A1A` fill, padding 14/22, label in coke. The hero and close use "Add it to CI"; setup uses "Copy the CI workflow". The lamp switches on when it enters.
- **Quiet command box**: `#0E0F12` fill, 1 px seam, padding 13/16, code in ingot `#7EE0A1`.
- **Terminal**: `#0E0F12` fill, 1 px seam, padding 16/16–18, gap 4.
  - Survivors and FAIL rows use slag `#FF5A4E`.
  - PASS rows and fix lines use ingot `#7EE0A1`.
  - Comments use ash.
  - A small caption sits under it ("example · …", "captured · …").
- **Figure**: 1 px seam rule on top and padding-top 20, then the figure, its desc (body) and the source.
  - Hot figures use slag with a 28 px glow (`#FF5A4E55`).
- **Source link**: Geist 13, link blue `#5CB2FF`, prefixed with `↗`. Targets:
  - Faros AI 2025: https://www.faros.ai/blog/ai-productivity-paradox-report-2025
  - Faros AI 2026 (both figures): https://faros.ai/blog/ai-acceleration-whiplash-takeaways
  - arXiv 2606.18168: https://arxiv.org/html/2606.18168v1
  - Kiran's quote: https://dev.to/honeykiran/your-agent-wrote-1800-tests-almost-none-of-them-matter-2487
  - GitClear (assay): https://www.gitclear.com/ai_assistant_code_quality_2025_research
  - benchmarks: `docs/benchmarks.md` on GitHub
  - README · Value oracle: the README on GitHub
  - Thoughtworks (trust): https://www.thoughtworks.com/radar/techniques/mutation-testing
- **Rail** (walkthrough): three equal steps.
  - Active step: 2 px molten top rule and a molten label.
  - Idle steps: 1 px seam and an ash label.
- **CI bars** (time): the full run is 560 px in `#3A3D45`. This change is 6 px in molten (4.1 / 389.5 of the bar, rounded so it stays visible). Height 14.
- **Footer** (close): seam hairline on top, then the Logo, `docs` and `github`.
  - docs → https://github.com/coderefinery-dev/coderefinery#readme (until docs exist)
  - github → https://github.com/coderefinery-dev/coderefinery
  - No other links.

## Forge poses (`poses.json`)

The rest pose for every section is `u_scale` 0.72, heat 0.8 and spread 0.9. The heat centre and the metal sit in the section's clean area. Positions below are given as x / y.

| section | metal | where |
|---|---|---|
| hero | liquid blobs | low right, under the terminal (0.77 / 0.86) |
| why | liquid, hot / cold | left half (0.2 / 0.66) |
| walkthrough · measure | liquid blobs | top right of the free column (0.8 / 0.3) |
| walkthrough · assay | the blobs join into the block; Damascus starts | same place |
| walkthrough · refine | the block shines: light 1.8, Damascus full, width 0.42 | same place |
| gate | block, forward and lit (width 0.5) | right half (0.79 / 0.42) |
| time | flat bar (width 0.72), furnace steel, cool light | low right (0.75 / 0.7) |
| setup | brick (width 0.44) | low left, under the short text column (0.25 / 0.74) |
| trust | wide plate (width 0.66) | low right, under the figures (0.7 / 0.84) |
| close | hero framing: a full Damascus block turning once | right of centre (0.78 / 0.5, size 0.62) |

**Transitions:**
- Between sections the forge erupts during content phase 90–100 of the outgoing section and 0–20 of the incoming one.
- `u_scale` goes 0.72 → peak → 0.72, ease-in-out, with heat 1 and spread 1.4 at the peak. The heat centre glides from the old clean area to the new one.
- After the peak the forge settles over ~900 ms.
- Major hand-overs peak at **1.7**: hero → why, why → walkthrough, walkthrough → gate, trust → close. The others peak at **1.2**.
- Inside the walkthrough the three beats do not erupt; the pose interpolates at rest scale.
- Reduced motion: rest poses only.

## Scroll model

- Each section is a pinned stage one viewport tall, driven by its own track P 0–100:
  - **enter 0–20**: the main elements arrive and the forge lands.
  - **glide to 70**: the rest of the content arrives.
  - **hold 70–90**: the reader reads.
  - **leave 90–100**: the content leaves and the forge erupts.
- The walkthrough is **one pinned stage with three snap points** (measure, assay, refine).
  - The rail is its only navigation.
  - The output block swaps in place.
  - The block stays top right through all three beats.

**Hero rule:**
- The hero plays its enter on load: the headline lines reveal, the terminal types once (~1.2 s), and the CTA lamp switches on.
- The first scroll down from the top does not hold. It glides straight to the why section.

## Motion per section

| section | motion |
|---|---|
| hero | headline lines reveal; the terminal types once; CTA lamp; blobs fade in over 1.2 s |
| why | speed counters as each figure row enters; the hot figures glow |
| walkthrough | rail 1 → 2 → 3 on snap; output swaps; assay findings light, then the fix lines arrive in green; refine survivors light red one by one and the zero-kill test dims |
| gate | ratchet rows play in order; the FAIL lamp glows and a light sweeps the block; the floor steps down to 288 |
| time | the 389.5 s bar shrinks to 4.1 s with the scroll (scrub); counters |
| setup | snippet lines reveal; the copy button lamp |
| trust | counters only |
| close | the block's 360° turn; CTA lamp |
