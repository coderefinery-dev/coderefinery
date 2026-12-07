import { h } from "../dom";

export interface SpecField {
  key: string;
  value: string;
}

/**
 * SpecStrip: the header of a spec sheet, N equal cells split by seam hairlines (key in Victor 11, value in Courier 15).
 * A description list: `<dl>` of `<div><dt/><dd/></div>`. The cells are the reveal items of the group it is in (or put
 * `data-reveal="clock"` on the returned list yourself; `reveal` does it with the header's 60 ms stagger).
 */
export function SpecStrip(fields: readonly SpecField[], opts: { reveal?: boolean } = {}): HTMLElement {
  const attrs: Record<string, string> = { class: "spec" };
  if (opts.reveal) Object.assign(attrs, { "data-reveal": "clock", "data-stagger": "60", "data-duration": "400" });
  return h(
    "dl",
    attrs,
    ...fields.map((f) => h("div", { class: "spec__cell" }, h("dt", { class: "spec__key" }, f.key), h("dd", { class: "spec__value" }, f.value))),
  );
}
