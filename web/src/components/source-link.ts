import { SVG_NS, h } from "../dom";

/** The blue "open" mark of a source: a rounded square with a north-east arrow (the design's emoji glyph, drawn so it never depends on a system font). */
function icon(): SVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "src__icon");
  svg.setAttribute("viewBox", "0 0 14 14");
  svg.setAttribute("aria-hidden", "true");
  const box = document.createElementNS(SVG_NS, "rect");
  for (const [k, v] of Object.entries({ width: "14", height: "14", rx: "2", fill: "currentColor" })) box.setAttribute(k, v);
  const arrow = document.createElementNS(SVG_NS, "path");
  arrow.setAttribute("d", "M4.2 9.8 9.6 4.4M5.4 4.2h4.4v4.4");
  for (const [k, v] of Object.entries({ fill: "none", stroke: "#0b0c0e", "stroke-width": "1.6", "stroke-linecap": "square" })) arrow.setAttribute(k, v);
  svg.append(box, arrow);
  return svg;
}

/** Source of a figure: icon + label, opens the source in a new tab. Courier 12, link blue (tokens: --link). */
export function SourceLink(o: { label: string; href: string }): HTMLAnchorElement {
  return h("a", { class: "src", href: o.href, target: "_blank", rel: "noopener noreferrer" }, icon(), h("span", {}, o.label));
}
