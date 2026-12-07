import { SVG_NS } from "../dom";

/**
 * Draw preset: a bordered box draws its border (stroke-dashoffset on an SVG rect, 0-60 % of --p), then its ground
 * fades in (40-100 %). Never animates width / height. Pure CSS on --p (src/styles/motion.css), so put the box in a
 * reveal group as an item (data-i) and it draws with the scroll; or drive --p yourself.
 *
 * `drawBox(el, {stroke, width, ground})` marks `el` (data-draw), injects the SVG border and sets the colours.
 * Give the box no CSS border of its own (the SVG is the border, drawn inside the box: border-box geometry).
 */
export function drawBox(el: HTMLElement, opts: { stroke?: string; width?: number; ground?: string } = {}): HTMLElement {
  el.dataset.draw = "";
  if (opts.stroke) el.style.setProperty("--draw-stroke", opts.stroke);
  if (opts.width != null) el.style.setProperty("--draw-width", `${opts.width}px`);
  if (opts.ground) el.style.setProperty("--draw-ground", opts.ground);
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "draw__svg");
  svg.setAttribute("aria-hidden", "true");
  const rect = document.createElementNS(SVG_NS, "rect");
  for (const [k, v] of Object.entries({ x: "0", y: "0", width: "100%", height: "100%", pathLength: "1" })) rect.setAttribute(k, v);
  svg.append(rect);
  el.prepend(svg);
  return el;
}
