import type { Stage } from "../../components/stage-list";

/** impact copy, as designed (pen O0jJT). Open items: stage 2 '3.5 min' and 'tests … · mutants …' have no source. */
export const copy = {
  title: "You changed one function. Run only the tests that touch it.",
  lede: "Each test recorded the lines it runs. The change is matched against those footprints: only those tests run, only the changed function's mutants run, and the rest is carried from main.",
  stages: [
    { no: "1", title: "the usual way", desc: "every test, every mutant", time: "6.2 min", counts: "tests 494 / 494 · mutants 303 / 303", tone: "ash" },
    { no: "2", title: "footprints match", desc: "matching the change against each test's lines", time: "3.5 min", counts: "tests … · mutants …", tone: "ember" },
    { no: "3", title: "only what it touches", desc: "3 tests and 3 mutants run · the rest carried from main", time: "2.75 s", counts: "tests 3 / 494 · mutants 3 / 303", tone: "molten" },
  ] satisfies Stage[],
  result: "0.7 % of the full run",
  source: "flask · 2026-11-09",
  chipFile: "src/flask/helpers.py · get_flashed_messages()",
  chipWhat: "a local renamed: flashes → messages (8×)",
  caption: { all: "494 tests · all running", matching: "matching footprints…", done: "3 ran · 491 carried from main" },
  sharesHead: "one changed function · share of the full run (track = 100 %)",
  /** flask, bench/results/tests-elimination.json, 2026-11-09 */
  shares: [
    { repo: "flask", label: "0.7 %", px: 4 },
    { repo: "fzf", label: "0.7 %", px: 4 },
    { repo: "ts-pattern", label: "2.9 %", px: 16 },
    { repo: "commons-cli", label: "4.4 %", px: 25 },
    { repo: "bytes", label: "4.6 %", px: 26 },
  ],
} as const;
