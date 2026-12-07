import "../styles/components/level-tag.css";
import { h } from "../dom";

export type Level = "unit" | "integration" | "e2e";

/** the chip in the suites table */
export function LevelTag(level: Level, word: string): HTMLElement {
  return h("span", { class: "level level-tag", "data-level": level }, word);
}

/** a legend column: coloured top rule, the level's word and what it means */
export function LevelColumn(level: Level, word: string, text: string): HTMLElement {
  return h("div", { class: "level level-col", "data-level": level }, h("div", { class: "level-col__name" }, word), h("div", { class: "level-col__text" }, text));
}
