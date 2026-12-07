import "../styles/components/hold-stamp.css";
import { h } from "../dom";
import { drawBox } from "../motion/draw";

/**
 * HoldStamp (spec Q8GK0x): the hold-point tag. A 2 px molten frame (the draw preset: border first, then the content),
 * a punched hole, the word (Chakra 72 molten; a `stop` lamp, the one that glows), a seam rule, key/value fields and a
 * note. The whole tag glows while the word is lit. `ground` fills the tag after its frame has drawn (default none).
 */
export function HoldStamp(o: { word: string; fields: { key: string; value: string }[]; note: string; ground?: string; className?: string }): {
  el: HTMLElement;
  word: HTMLElement;
  content: HTMLElement;
} {
  const word = h("p", { class: "stamp__word", "data-lamp": "stop" }, o.word);
  const content = h(
    "div",
    { class: "stamp__content" },
    h("i", { class: "stamp__hole", "aria-hidden": "true" }),
    word,
    h("i", { class: "stamp__rule", "aria-hidden": "true" }),
    h(
      "dl",
      { class: "stamp__fields" },
      ...o.fields.map((f) => h("div", { class: "stamp__field" }, h("dt", {}, f.key), h("dd", {}, f.value))),
    ),
    h("p", { class: "stamp__note" }, o.note),
  );
  const el = h("div", { class: `stamp${o.className ? ` ${o.className}` : ""}` }, content);
  drawBox(el, { stroke: "var(--molten)", width: 2, ground: o.ground });
  return { el, word, content };
}
