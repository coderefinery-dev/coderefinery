/**
 * Every string of the walkthrough (Pen tX9eP measure, gCiLa assay, F5hJj refine; layout storyboard R6GV2). Owner:
 * edit here. The output blocks are captured from the measured example (web/data/stepper-example.json).
 */
import type { TermLine } from "../../components/terminal";

export interface Beat {
  key: "measure" | "assay" | "refine";
  /** the rail step */
  rail: string;
  title: string;
  command: string;
  body: string;
  note: string;
  source?: { label: string; href: string };
  terminal: { lines: TermLine[]; caption: string; label: string };
}

export const copy = {
  label: "one change · eight passing tests",
  title: "Here is what they need.",
  railLabel: "the three steps",
  beats: [
    {
      key: "measure",
      rail: "1 · measure",
      title: "Run the suite once and keep everything.",
      command: "$ coderefinery measure --suite unit --per-test --mutants -- pytest",
      body: "You pass the test command you already run. measure records each result, the coverage, the lines every test executes, and which tests fail when a small bug is planted.",
      note: "For the reviewer: the suite runs once. The next two steps read what was stored and run nothing.",
      terminal: {
        label: "measure output",
        lines: [
          { text: "unit  pytest  ran  8 passed, 0 failed" },
          { text: "layers: results coverage footprints mutants" },
          { text: "" },
          { text: "mutants: 6 killed, 2 survived, 0 uncovered", tone: "fail" },
        ],
        caption: "captured · web/data/stepper-example.json",
      },
    },
    {
      key: "assay",
      rail: "2 · assay",
      title: "Score the code.",
      command: "$ coderefinery assay",
      body: "assay finds functions that are complex and thinly tested, and functions that are copies of each other under different names. The agent reads the same output, splits one and merges the other.",
      note: "For the reviewer: a finding with a file and a line, not a diff to read for smells.",
      source: { label: "Copy-pasted code rose from 8.3% to 12.3% of changed lines, 2021 → 2024 · GitClear", href: "https://www.gitclear.com/ai_assistant_code_quality_2025_research" },
      terminal: {
        label: "assay output, then the output after the agent's fix",
        lines: [
          { text: "CRAP: 1 of 4 functions at CRAP ≥ 10.0" },
          { text: "1fe2b42c  13.1  shipping  src/shop/quote.py:5" },
          { text: "Duplicates: 1 pair at score ≥ 0.80" },
          { text: "0b2a7793  1.00  pricing.py:4-9  pricing.py:12-17" },
          { text: "" },
          { text: "after the fix: CRAP 0 of 6 · 0 pairs", tone: "pass" },
          { text: "8 passed · 840 calls, 0 differences", tone: "pass" },
        ],
        caption: "the agent's first version, then its fix",
      },
    },
    {
      key: "refine",
      rail: "3 · refine",
      title: "Name the tests that check nothing.",
      command: "$ coderefinery refine",
      body: "Change total >= 100 to total > 100 and an order of exactly 100 loses free shipping. All eight tests stay green. Three of the eight catch no planted bug.",
      note: "For the reviewer: two assertions to ask for, by line, and five tests whose pass tells you nothing new.",
      terminal: {
        label: "refine output",
        lines: [
          { text: "Gaps: 2 survivors" },
          { text: "eead5bdd  pricing.py:9  survived: >= -> >", tone: "fail" },
          { text: "6720f55c  quote.py:8    survived: >= -> >", tone: "fail" },
          { text: "" },
          { text: "Kills: 8 tests, 6 killed ·", tone: "fail" },
          { text: "       3 kill nothing, 2 shadowed", tone: "fail" },
          { text: "f3f811ee  test_quote_returns_a_number   0 kills", tone: "fail" },
        ],
        caption: "captured · after the refactor, same eight tests",
      },
    },
  ] satisfies Beat[],
  /** refine: the zero-kill test's line dims once it has lit (index into its terminal lines) */
  zeroKillLine: 6,
} as const;
