import { h } from "../dom";
import { Logo } from "./logo";

export interface BarLink {
  label: string;
  href: string;
}

/**
 * The site bar (README "Nav", "Footer"): the Logo, a spacer and the links as labels. `nav` (the hero): a seam hairline
 * under it; `footer` (the close): a hairline over it.
 */
export function SiteBar(o: { kind: "nav" | "footer"; links: readonly BarLink[]; label: string }): HTMLElement {
  const links = o.links.map((l) => h("a", { class: "bar__link t-label", href: l.href, rel: "noopener" }, l.label));
  return h(
    o.kind === "nav" ? "header" : "footer",
    { class: `bar bar--${o.kind}` },
    Logo({ href: "/" }),
    h("span", { class: "bar__spacer", "aria-hidden": "true" }),
    h("nav", { class: "bar__nav", "aria-label": o.label }, ...links),
  );
}
