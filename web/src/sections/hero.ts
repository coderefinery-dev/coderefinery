import "../styles/sections/hero.css";
import { CommandBox } from "../components/command-box";
import { Highlight } from "../components/highlight";
import { Logo } from "../components/logo";
import { SpecStrip } from "../components/spec-strip";
import { h } from "../dom";
import { Beam, playBeam } from "../motion/beam";
import { drawBox } from "../motion/draw";
import { copy } from "./hero/copy";
import type { SectionDef } from "./types";

/**
 * hero: issuer bar (68) + spec strip (74) + hero (636); the forge (page canvas) draws the shader, not the section.
 * Pen node qXwBG; strings in ./hero/copy.ts. Load motion, once, on the clock (spec QHCCz): strip cells, headline
 * lines, the beam, the sub lines with the Highlight wiping in, the paragraph, the stamp border then its content.
 */
const heights = { final: 778 } as const;

/** a clock group: `delay` ms after the group is reached, items `stagger` ms apart */
const clock = (delay: number, stagger: number, duration: number) => ({
  "data-reveal": "clock",
  "data-delay": delay,
  "data-stagger": stagger,
  "data-duration": duration,
});

function bar(): HTMLElement {
  const docs = h("a", { class: "hero__link", href: copy.nav.docs.href, "aria-disabled": "true", tabindex: "-1" }, copy.nav.docs.label);
  docs.addEventListener("click", (e) => e.preventDefault());
  return h(
    "header",
    { class: "hero__bar" },
    Logo({ href: "/" }),
    h("p", { class: "hero__doctype" }, copy.docType),
    h("nav", { class: "hero__nav", "aria-label": "primary" }, docs, h("a", { class: "hero__link", href: copy.nav.github.href, rel: "noopener" }, copy.nav.github.label)),
  );
}

function headline(): HTMLElement {
  const [first, second] = copy.headline.lines;
  const line = (cls: string, text: string, i: number) => h("span", { class: `hero__line ${cls}`, "data-i": i }, text);
  return h(
    "h1",
    { class: "hero__headline", ...clock(0, 80, 360) },
    line("", first, 0),
    " ",
    line("", second, 1),
    " ",
    line("hero__line--molten", copy.headline.molten, 2),
  );
}

function sub(): HTMLElement {
  return h(
    "div",
    { class: "hero__lead", ...clock(600, 60, 300) },
    h(
      "div",
      { class: "hero__sub" },
      h("p", { class: "hero__subline", "data-i": 0 }, copy.sub.before),
      Highlight(copy.sub.highlight, { className: "hero__highlight", attrs: { "data-i": "1" } }),
      h("p", { class: "hero__subline", "data-i": 2 }, copy.sub.after),
    ),
    h("p", { class: "hero__context", "data-i": 3 }, copy.context),
  );
}

function stamp(): HTMLElement {
  const box = CommandBox({ variant: "stamp", command: copy.stamp.command, lines: copy.stamp.lines, title: copy.stamp.title, note: copy.stamp.note });
  drawBox(box, { stroke: "var(--molten)", width: 2 });
  box.dataset.i = "0";
  box.querySelector<HTMLElement>(".cmd__body")!.dataset.i = "1";
  return h("div", { class: "hero__tag", ...clock(560, 200, 360) }, box);
}

export const hero: SectionDef = {
  key: "hero",
  states: ["final"],
  defaultState: "final",
  heights,
  mount(root, opts) {
    const state = opts.state ?? this.defaultState;
    const beam = Beam({ width: 220, thickness: 4, className: "hero__beam" });
    const el = h(
      "section",
      { class: "sec sec-hero", "data-section": "hero", "data-state": state },
      bar(),
      SpecStrip(copy.strip, { reveal: true }),
      h("div", { class: "hero__main" }, h("div", { class: "hero__copy" }, headline(), beam, sub()), stamp()),
    );
    // narrow: the content's own height
    if (!opts.narrow) el.style.height = `${heights[state as keyof typeof heights]}px`;
    root.replaceChildren(el);
    if (!opts.settled) void playBeam(beam, { delay: 360 });
  },
};
