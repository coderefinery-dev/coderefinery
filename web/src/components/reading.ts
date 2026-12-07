import { h } from "../dom";
import { SourceLink } from "./source-link";

export type ReadingTone = "ember" | "slag" | "ingot";

export interface ReadingOpts {
  /** the tag next to the mark, e.g. "output went up first" */
  tag: string;
  /** colour of mark + tag */
  tone: ReadingTone;
  /** final text of the figure, e.g. "+441%" */
  figure: string;
  /** a figure that is a word, not a number: it is not counted */
  word?: boolean;
  label: string;
  source: { label: string; href: string };
  /** the live figure: slag colour plus glow once its count has landed (needs `tone: "slag"`) */
  hot?: boolean;
  /** the figure is the heading's text: heading level (default 3) */
  level?: 2 | 3 | 4;
}

/**
 * Reading (spec: an article, the figure is the heading's text). Parts, in reveal order: tag, figure, label, source
 * (each reveals in its own slice of the reading's --p, see components.css). Put the reading in a reveal group as an
 * item; the figure counts through `data-count` unless it is a word.
 */
export function Reading(o: ReadingOpts): HTMLElement {
  const figure = h(`h${o.level ?? 3}` as "h3", { class: "reading__figure", ...(o.word ? {} : { "data-count": "" }), ...(o.hot ? { "data-lamp": "fail", "data-hot": "" } : {}) }, o.figure);
  return h(
    "article",
    { class: "reading", "data-tone": o.tone },
    h("p", { class: "reading__tag" }, h("span", { class: "reading__mark", "aria-hidden": "true" }), h("span", {}, o.tag)),
    figure,
    h("p", { class: "reading__label" }, o.label),
    h("div", { class: "reading__source" }, SourceLink(o.source)),
  );
}
