/** Every string of the hero (issuer bar + spec strip + hero). Owner: edit here. */
import type { CommandToken } from "../../components/command-box";
import type { SpecField } from "../../components/spec-strip";

export const copy = {
  docType: "QUALITY CHECKS · for code written by agents",
  nav: {
    /** OPEN: the docs link has no target yet (spec: hide it until docs exist). Rendered as designed, href "#", aria-disabled. */
    docs: { label: "docs", href: "#" },
    github: { label: "github", href: "https://github.com/matheusAle/coderefinery" },
  },
  strip: [
    { key: "input", value: "one change @ HEAD" },
    { key: "steps", value: "measure → assay → refine" },
    { key: "method", value: "deterministic · no model" },
    { key: "stops at", value: "05 · gate, in CI" },
  ] satisfies SpecField[],
  headline: {
    /** two lines, as set in the design (owner copy, 2026-12-06) */
    lines: ["The same agent writes", "and tests the same code."],
    molten: "Nobody measures either.",
  },
  sub: {
    before: "Finds duplicate code and scores complexity.",
    highlight: "Mutation tests name the tests that check nothing.",
    after: "In CI, only the tests a change reaches run.",
  },
  context: "Agents write and review code faster than ever. Judging its quality, and whether its tests catch anything, takes checks that give the same answer every time. That is what keeps an agent on course.",
  stamp: {
    title: "INSTALL THE SKILL",
    command: "npx skills add matheusAle/coderefinery",
    lines: [
      [{ text: "npx", tone: "symbol" }, { text: "skills add" }],
      [{ text: "matheusAle/coderefinery", tone: "value" }],
    ] satisfies CommandToken[][],
    note: "Installs the agent's playbook. The tool is one static Go binary with zero runtime deps.",
  },
} as const;
