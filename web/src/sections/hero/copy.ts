/** Every string of the hero (Pen oOAl9, storyboard v5 nXdrn, approved 2026-12-24). Owner: edit here. */
import type { TermLine } from "../../components/terminal";
import { CI, DOCS, INSTALL, REPO } from "../links";

export const copy = {
  nav: { label: "primary", links: [{ label: "docs", href: DOCS }, { label: "github", href: REPO }] },
  label: "quality checks for code written by agents",
  /** two display lines, chalk then molten; the second is also the page title's second half */
  headline: ["Agents write the code and the tests.", "A green run proves neither."],
  lead: "One static binary runs each test suite once and records what every test really runs. It names the risky functions, the copied code, the bugs your tests let through and the tests that check nothing.",
  action: { label: "Add it to CI", href: CI },
  command: INSTALL,
  note: "Deterministic: no model in the loop, no server. The same commit gives the same answer every time.",
  terminal: {
    label: "example output: pytest, then coderefinery refine",
    lines: [
      { text: "$ pytest" },
      { text: "8 passed in 0.01s" },
      { text: "" },
      { text: "$ coderefinery refine" },
      { text: "Gaps: 2 survivors" },
      { text: "eead5bdd  pricing.py:9  survived: >= -> >", tone: "fail" },
      { text: "6720f55c  quote.py:8    survived: >= -> >", tone: "fail" },
      { text: "" },
      { text: "Kills: 8 tests · 3 kill nothing, 2 shadowed", tone: "fail" },
    ] satisfies TermLine[],
    caption: "example · an agent's change, 8 tests, all green",
  },
} as const;
