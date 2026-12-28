import { h } from "../dom";

/**
 * Source of a figure: the "↗" mark (drawn by CSS, so the link text is the label) + label, opens the source in a new tab. small role (Geist 13; the mark is Geist's own
 * glyph, self-hosted in its symbols subset), link blue (tokens: --link).
 */
export function SourceLink(o: { label: string; href: string }): HTMLAnchorElement {
  return h("a", { class: "src", href: o.href, target: "_blank", rel: "noopener noreferrer" }, h("span", { class: "src__label" }, o.label));
}
