import { SVG_NS } from "../../dom";

/** footprint origin (under the chip) and the centres of the three lit cells */
const ORIGIN: [number, number] = [760.5, 150];
const FORK_Y = 180;
const FOOT: { end: [number, number]; k2: string; fin: string }[] = [
  { end: [793.5, 371], k2: "M760.5 150v30h-.5l.493-.085 33 191-.986 .17-33.007-191.042v-30.043z", fin: "M760.75 150v30h-.75l.739-.128 33 191-1.478 .256-33.011-191.064v-30.064z" },
  { end: [947.5, 481], k2: "M760.5 150v30h-.5l.425-.264 187 301-.85 .528-187.075-301.121v-30.143z", fin: "M760.75 150v30h-.75l.637-.396 187 301-1.274 .792-187.113-301.182v-30.214z" },
  { end: [1123.5, 327], k2: "M760.5 150v30h-.5l.188-.463 363 147-.376 .926-363.312-147.126v-30.337z", fin: "M760.75 150v30h-.75l.281-.695 363 147-.562 1.39-363.469-147.19v-30.505z" },
];

export interface Footprints {
  svgs: SVGSVGElement[];
  /** draw 0..1 (reveal along the wedge), fin = the thicker settled wedge */
  render(draw: number, fin: boolean): void;
}

/** the three footprint wedges from the change chip to its tests; revealed along the line by a mask */
export function footprints(): Footprints {
  const parts = FOOT.map((f, i) => {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 1440 900");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("class", "imp-foot");
    svg.setAttribute("aria-hidden", "true");
    const defs = document.createElementNS(SVG_NS, "defs");
    const mask = document.createElementNS(SVG_NS, "mask");
    mask.setAttribute("id", `imp-mask-${i}`);
    mask.setAttribute("maskUnits", "userSpaceOnUse");
    for (const [k, v] of Object.entries({ x: "0", y: "0", width: "1440", height: "900" })) mask.setAttribute(k, v);
    const ln = document.createElementNS(SVG_NS, "path");
    ln.setAttribute("d", `M${ORIGIN[0]} ${ORIGIN[1] - 2}V${FORK_Y}L${f.end[0]} ${f.end[1]}`);
    ln.setAttribute("fill", "none");
    ln.setAttribute("stroke", "#fff");
    ln.setAttribute("stroke-width", "12");
    const len = FORK_Y - ORIGIN[1] + 2 + Math.hypot(f.end[0] - ORIGIN[0], f.end[1] - FORK_Y) + 2;
    ln.setAttribute("stroke-dasharray", String(len));
    mask.append(ln);
    defs.append(mask);
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("fill", "#ff6a1a");
    svg.append(defs, path);
    return { svg, path, ln, len };
  });
  return {
    svgs: parts.map((p) => p.svg),
    render(draw, fin) {
      parts.forEach((p, i) => {
        p.ln.setAttribute("stroke-dashoffset", String(p.len * (1 - draw)));
        p.path.setAttribute("d", fin ? FOOT[i]!.fin : FOOT[i]!.k2);
        // drawn completely = exactly the settled drawing: drop the reveal mask (it is a straight chord, not the wedge)
        if (draw >= 1) p.path.removeAttribute("mask");
        else p.path.setAttribute("mask", `url(#imp-mask-${i})`);
        p.svg.style.opacity = fin ? "1" : "0.8";
        p.svg.style.visibility = draw > 0 ? "visible" : "hidden";
      });
    },
  };
}
