import { h } from "../dom";
import { SourceLink } from "./source-link";

export interface FigureCopy {
  value: string;
  desc: string;
  source: { label: string; href: string };
  /** hot: slag with a glow (README "Figure") */
  hot?: boolean;
  /** a small ash note under the source */
  caveat?: string;
}

/**
 * Figure (README "Figure"): a hairline on top, the figure (Martian Mono 56), its desc (body) and the source. The figure
 * runs the speed counter once its item is in (`data-count`); a hot one is a lamp whose glow comes on after the count.
 */
export function Figure(f: FigureCopy): HTMLElement {
  const num = h("p", { class: "fig__num", "data-count": "", "data-hot": f.hot, "data-lamp": f.hot ? "hot" : undefined }, f.value);
  return h(
    "article",
    { class: "fig" },
    num,
    h("p", { class: "fig__desc" }, f.desc),
    h("p", { class: "fig__src" }, SourceLink(f.source)),
    f.caveat ? h("p", { class: "fig__cav t-small" }, f.caveat) : null,
  );
}
