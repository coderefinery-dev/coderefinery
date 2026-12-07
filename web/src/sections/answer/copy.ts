/** Every string of the answer section. Owner: edit here. */
export const copy = {
  headline: ["Review can't keep up.", "Measurement can."],
  body: "coderefinery reads your suites' coverage and profiling reports to find the uncovered branches and the missing tests. It runs mutation tests in place and names the tests that check nothing.",
  highlight: "No model is in the loop.",
  example: {
    label: "the example on this page",
    lead: "An agent wrote two small files and eight tests. Everything passes.",
    /** from data/stepper-example.json (stage start): file line counts and the test count */
    files: [
      { dir: "src/shop/", name: "pricing.py", meta: "17 lines" },
      { dir: "src/shop/", name: "quote.py", meta: "24 lines" },
      { dir: "", name: "tests/", meta: "8 tests" },
    ],
    result: "8 passed in 0.01s",
  },
  /** figures are recalled from the inspection section (not counted here) */
  rows: [
    {
      figure: "+441%",
      label: "median time in review",
      title: "Checks you can trust shorten the time to merge.",
      body: "measure builds on your suites' coverage and profiling reports to find the missing tests and the uncovered branches.",
      tool: "measure",
    },
    {
      figure: "8.3 → 12.3%",
      label: "copy-pasted lines · agents reimplement functions instead of reusing them",
      title: "Duplicates found by structure, not names.",
      body: "assay flags function pairs at Jaccard ≥ 0.80 and the code no test reaches.",
      tool: "assay",
    },
    {
      figure: "80.2%",
      label: "agent test patches with a weak oracle · the first green run is trusted blindly",
      title: "Tests judged by what they catch.",
      body: "refine runs mutation tests and flags the tests that catch no regression.",
      tool: "refine",
    },
    {
      /** OPEN: "+31%" here vs "31%" in the inspection section: one format (report: "31% more PRs merge with no review") */
      figure: "+31%",
      label: "more PRs merged with no review",
      title: "A gate that cannot be talked past.",
      body: "Set your baselines and block any pull request that would lower them: duplicates, test coverage and complexity, in one command.",
      tool: "gate",
    },
  ],
} as const;
