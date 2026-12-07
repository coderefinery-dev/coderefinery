/** Every string of the inspection section. Sources are the URLs from the pains report. Owner: edit here. */
import type { ReadingOpts } from "../../components/reading";

export const copy = {
  headline: "Code arrives faster than anyone can check it.",
  lead: ["What teams reported in 2025–2026,", "from telemetry, a 211M-line dataset", "and an 86,156-patch study."],
  /** reading order: row 1 (output, review, skipped), row 2 (tests, copies, adoption) */
  readings: [
    {
      tag: "output went up first",
      tone: "ember",
      figure: "+98%",
      label: "merged PRs per developer",
      source: { label: "Faros AI · productivity paradox · 2025", href: "https://www.faros.ai/blog/ai-productivity-paradox-report-2025" },
    },
    {
      tag: "review grew faster than output",
      tone: "slag",
      figure: "+441%",
      hot: true,
      label: "median time in review",
      source: { label: "Faros AI · acceleration whiplash · 2026", href: "https://faros.ai/blog/ai-acceleration-whiplash-takeaways" },
    },
    {
      tag: "the review gets skipped",
      tone: "slag",
      figure: "31%",
      label: "more PRs merged with no review",
      source: { label: "Faros AI · 2026", href: "https://faros.ai/blog/ai-acceleration-whiplash-takeaways" },
    },
    {
      tag: "green tests that check nothing",
      tone: "slag",
      figure: "80.2%",
      hot: true,
      label: "of agent test patches with weak or no oracle",
      source: { label: "arXiv 2606.18168 · 86,156 patches · June 2026", href: "https://arxiv.org/html/2606.18168v1" },
    },
    {
      tag: "duplication instead of reuse",
      tone: "ember",
      figure: "8.3 → 12.3%",
      label: "copy-pasted share of changed lines",
      source: { label: "GitClear · 211M lines · 2021 → 2024", href: "https://www.gitclear.com/ai_assistant_code_quality_2025_research" },
    },
    {
      tag: "against “perpetually green” AI tests",
      tone: "ingot",
      figure: "Adopt",
      word: true,
      label: "mutation testing, Thoughtworks Radar",
      source: { label: "Thoughtworks Technology Radar · Nov 2026", href: "https://www.thoughtworks.com/radar/techniques/mutation-testing" },
    },
  ] satisfies Omit<ReadingOpts, "level">[],
} as const;
