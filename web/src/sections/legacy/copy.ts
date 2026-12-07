import type { Tok } from "../../components/code-panel";

/**
 * legacy copy, as designed (pen qecUi). Open items: the stats repeat impact's numbers (494 / 3 / 2.75 s / 6.2 min), and the
 * decision line is shortened from the real fixtures/go line (show the real one or label it 'example').
 */
export const copy = {
  headline: ["Years of debt don't block", "the first merge.", "Only new findings fail."],
  lead: "Turn it on in a repo with history. Old findings stay listed and never block, and every fix becomes the new floor. When a finding is the right call, accept it on the record.",
  stats: [
    { value: "494", label: "tests in the suite", tone: "chalk" },
    { value: "3", label: "ran for a one-function change", tone: "molten" },
    { value: "2.75 s", label: "instead of 6.2 min", tone: "ingot" },
  ],
  source: "flask · measured 2026-11-09",
  command: [
    [["$ ", "molten"], ["coderefinery ", "chalk"], ["decide accept ", "molten"], ["a7285647 ", "level"], ["\\", "ash"]],
    [["    --why ", "symbol"], ['"parser is complex by nature" ', "value"], ["\\", "ash"]],
    [["    --expires ", "symbol"], ["2027-03-01", "level"]],
  ] satisfies Tok[][],
  diff: {
    file: ".coderefinery/decisions/decisions.jsonl",
    tag: "+1",
    lines: [
      [['+ {"verdict":"accept","who":"matheus",', "value"]],
      [['+  "why":"parser is complex by nature",', "value"]],
      [['+  "expires":"2027-03-01"}', "value"]],
    ] satisfies Tok[][],
  },
  steps: [
    { name: "1 · recorded", text: "who, why, when, until when", color: "var(--ingot)" },
    { name: "2 · reviewed", text: "a diff in the pull request, like code", color: "var(--code-symbol)" },
    { name: "3 · expires", text: "after the date it gates again", color: "var(--level-integration)" },
  ],
} as const;
