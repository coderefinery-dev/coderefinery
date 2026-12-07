import type { PillTone } from "../../components/status-pill";

/**
 * steps: every string of the section, copied from the Pen frames (Y8aaGd 01, NWno5 "Steps" 02, mvBRM 03, Xag6y 04,
 * cYBhH 05; exact text in designs/reference/v4-steps-keyframes.html and v4-reference.html).
 *
 * Status pills keep the design text. Where a pill matches the measured example (web/data/stepper-example.json) the
 * JSON path is noted next to it.
 *
 * OPEN (v4 README, spec QHCCz FIX): step 01's figures (115 lines, +84 −12 · +31 −4, 12 tests added, CI ✓ in 41s) are
 * not in the example capture; kept as designed until the owner supplies real ones or labels them 'example'.
 */
export interface Pill {
  tone: PillTone;
  word: string;
  detail: string;
}
export interface Finding {
  /** Courier name line (step 02 has none) */
  name?: string;
  how: string;
  gap: string;
  pill?: Pill;
}
export interface Tab {
  num: string;
  /** the command label until the beam has passed the tab ('done' then); 05 reads 'CI' */
  key: string;
  title: string;
}
export interface PlainStep {
  kind: "plain";
  /** step 02: the command chip above the lead */
  chip?: string;
  lead: string;
  quote: string;
  rows: Finding[];
}
export interface GateStep {
  kind: "gate";
  title: string;
  quote: string;
  lead: string;
  rows: Finding[];
  stamp: { word: string; fields: { key: string; value: string }[]; note: string };
}
export type Step = PlainStep | GateStep;

export const copy = {
  title: "Five steps, one at a time.",
  note: "example · src/shop/pricing.py, src/shop/quote.py · draft copy",
  done: "done",
  gapKey: "closes the gap",
  tabsLabel: "Five steps",
  tabs: [
    { num: "01", key: "agent", title: "The change." },
    { num: "02", key: "measure", title: "What each test touches." },
    { num: "03", key: "assay", title: "The code." },
    { num: "04", key: "refine", title: "The tests." },
    { num: "05", key: "CI", title: "The gate." },
  ] satisfies Tab[],
  steps: [
    {
      kind: "plain",
      lead: "The agent writes the code and its tests in the same session. Even with a new context, things go missing, and a green run still lets them through.",
      quote: "Teams report · “the code is believable crap, which requires mindbogglingly boring and intense code reviews” — juancn, HN 45278819, Sep 2025",
      rows: [
        {
          name: "the diff",
          // OPEN: "115 lines" is not in the example capture
          how: "Two files changed, 115 lines, plus two test files the same session wrote.",
          gap: "a change bigger than a review",
          // OPEN: the line counts are not in the example capture
          pill: { tone: "neutral", word: "FILED", detail: "pricing.py +84 −12 · quote.py +31 −4" },
        },
        {
          name: "same session",
          how: "Code and tests come from one author, in one session; the run is taken on trust.",
          gap: "nothing checks the tests",
          pill: { tone: "neutral", word: "UNCHECKED", detail: "every test green" },
        },
        {
          name: "a second model",
          how: "A reviewer model reads the diff and the tests, not what the tests actually ran.",
          gap: "review without evidence",
          pill: { tone: "neutral", word: "UNCHECKED", detail: "review: “looks good”" },
        },
        {
          name: "a test sub-agent",
          how: "A dedicated agent writes tests against the code it sees, so its blind spots match the code's.",
          gap: "tests that mirror the code",
          // OPEN: "12 tests added" is not in the example capture (stages[0].tests.rows has 8)
          pill: { tone: "neutral", word: "UNCHECKED", detail: "12 tests added" },
        },
        {
          name: "a green run",
          how: "Pass or fail says the suite ran, not which lines it reached or which bugs it would catch.",
          gap: "green that proves nothing",
          // OPEN: "41s" is not in the example capture (stages[0].pytest.line is "8 passed in 0.01s")
          pill: { tone: "pass", word: "PASS", detail: "CI ✓ in 41s" },
        },
      ],
    },
    {
      kind: "plain",
      chip: "measure",
      lead: "wraps your test command and records the coverage footprint of every test case, so it knows exactly what your suites never run.",
      quote: "Teams report · Without a record of what each test ran, nobody can say which tests a change needs.",
      rows: [
        {
          how: "vitest, jest, mocha, node --test, pytest, go test, mvn, gradle, cargo/nextest, kaocha; reporter, coverage and footprint hooks added for you.",
          gap: "no setup per runner",
        },
        {
          how: "Line and branch coverage across the repo. Never-loaded files count at 0%; ignore pragmas are counted.",
          gap: "files no test loads look clean",
        },
        {
          how: "The lines, arms and direct targets each test executed. Python, Go, JS/TS, Java, Rust.",
          gap: "nobody knows which test runs what",
          // stepper-example.json: stages[0].tests.rows (8 rows) · stages[3].footprints.matrix (8 tests)
          pill: { tone: "pass", word: "PASS", detail: "8 footprints recorded" },
        },
        {
          how: "Operator, boolean and constant mutants, run only against the tests covering each site. Flaky killers are not credited.",
          gap: "a green run that stays green with a bug",
        },
      ],
    },
    {
      kind: "plain",
      lead: "assay computes complexity and duplicates, and finds the code branches no test ever ran.",
      quote: "Teams report · agents “generate code that is repetitive. It misses opportunities for extraction” — jacquesm, HN 50059523, Oct 2026",
      rows: [
        {
          name: "CRAP",
          how: "Complexity × untested code, from the union of every suite's coverage.",
          gap: "tangled code with thin tests",
          // stepper-example.json: steps.complexity.before (shipping, crap 13.125 > stages[0].crap.threshold 10)
          pill: { tone: "fail", word: "FAIL", detail: "shipping()" },
        },
        {
          name: "duplicates",
          how: "Structural Jaccard on functions (≥ 0.80), plus duplicate JSX subtrees.",
          gap: "the same function reimplemented",
          // stepper-example.json: stages[0].duplicates.pairs[0] (0b2a7793, member_price ~ bulk_price, score 1)
          pill: { tone: "warn", word: "WARN", detail: "member_price() ≈ bulk_price()" },
        },
        {
          name: "not measured",
          how: "Files no suite covers, with the call to add, and test files no call ran.",
          gap: "code outside every suite",
        },
        {
          name: "React metrics",
          how: "Props, nesting, hooks and inline handlers for components and hooks.",
          gap: "components that grow unchecked",
        },
      ],
    },
    {
      kind: "plain",
      lead: "refine runs mutation tests: it plants small bugs on purpose and flags the tests that catch no regression.",
      quote: "Teams report · 80.2% of 86,156 agent-authored test patches carry weak or no oracle — arXiv 2606.18168, Jun 2026",
      rows: [
        {
          name: "gaps",
          how: "Surviving mutants, uncovered lines, untested branch arms, coverage-ignore pragmas.",
          gap: "weak or missing assertions",
          // stepper-example.json: stages[3].kills.survivors (2 survivors)
          pill: { tone: "fail", word: "FAIL", detail: "survivors" },
        },
        {
          name: "kills",
          how: "Per-test and unique kills; zero-kill and shadowed tests, found by set cover.",
          gap: "tests that catch no regression",
          // stepper-example.json: stages[3].kills.zero_kill (3 tests)
          pill: { tone: "warn", word: "WARN", detail: "zero-kill tests" },
        },
        {
          name: "footprints",
          how: "Re-tested dependencies, and tests that are the only guard of a path.",
          gap: "the same path tested again and again",
        },
        {
          name: "levels",
          how: "Unit vs integration vs e2e on the same function, from --kind or inferred.",
          gap: "code only covered by e2e",
        },
        {
          name: "duplicated tests",
          how: "Near-copies of test functions, across suites too.",
          gap: "copied tests that count twice",
        },
      ],
    },
    {
      kind: "gate",
      title: "The gate. The change stops here until the checks pass.",
      quote: "Teams report · “agents optimize for the metric, not the intent” — slopmop, PyPI, 2026",
      lead: "Set the gates once. In CI, only the tests a change affects run, and only what got worse blocks the merge.",
      rows: [
        {
          name: "metric gates",
          how: "Coverage, CRAP, duplication and kill rate: no drop, a min or max, or a threshold on changed lines only.",
          gap: "quality that slips one PR at a time",
        },
        {
          name: "finding ratchet",
          how: "New findings fail; old debt never blocks. Every fix becomes the floor.",
          gap: "gates nobody can turn on",
        },
        {
          name: "--affected",
          how: "Only the tests whose footprints touch the change; only changed functions mutated.",
          gap: "full runs on every change",
        },
        {
          name: "store merge",
          how: "Unions parallel CI jobs' stores and gates the union.",
          gap: "split jobs judged in pieces",
        },
      ],
      stamp: {
        word: "STOP",
        fields: [
          { key: "stops at", value: "05 · gate" },
          { key: "waits for", value: "the checks in CI" },
          { key: "passes when", value: "nothing got worse" },
        ],
        note: "example · draft copy",
      },
    },
  ] satisfies Step[] as Step[],
};
