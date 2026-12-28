/** Every string of the why section (Pen HaVA0, storyboard v5 nXdrn). Owner: edit here. Sources: README "Source link". */
import type { FigureCopy } from "../../components/figure";

const FAROS_2025 = "https://www.faros.ai/blog/ai-productivity-paradox-report-2025";
const FAROS_2026 = "https://faros.ai/blog/ai-acceleration-whiplash-takeaways";

export const copy = {
  title: "Agents write faster than your team can check.",
  lead: "Output went up, and review went up faster. PRs are bigger, more of them merge with no review, and the tests the same agent writes often assert nothing that matters.",
  /** two rows of two, in reading order */
  figures: [
    [
      { value: "+98%", desc: "merged PRs per developer", source: { label: "Faros AI · 2025", href: FAROS_2025 } },
      { value: "+441%", desc: "median time in review", source: { label: "Faros AI · 2026", href: FAROS_2026 }, hot: true },
    ],
    [
      { value: "31% more", desc: "PRs merged with no review", source: { label: "Faros AI · 2026", href: FAROS_2026 } },
      { value: "80.2%", desc: "agent test patches with weak or no oracle", source: { label: "arXiv 2606.18168", href: "https://arxiv.org/html/2606.18168v1" }, hot: true },
    ],
  ] satisfies FigureCopy[][],
  quote: { text: "“The agent is not disobedient. It is obedient to the wrong score.” — Kiran, DEV", href: "https://dev.to/honeykiran/your-agent-wrote-1800-tests-almost-none-of-them-matter-2487" },
} as const;
