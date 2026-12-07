import { h } from "../dom";

/** Wordmark: "code" chalk + "refinery" molten + block cursor, Azeret Mono 700 (reference node "Logo"). */
export function Logo(opts: { href?: string } = {}): HTMLElement {
  const inner = [h("span", { class: "logo__code" }, "code"), h("span", { class: "logo__refinery" }, "refinery"), h("span", { class: "logo__cursor", "aria-hidden": "true" })];
  return opts.href
    ? h("a", { class: "logo", href: opts.href, "aria-label": "coderefinery" }, ...inner)
    : h("span", { class: "logo", role: "img", "aria-label": "coderefinery" }, ...inner);
}
