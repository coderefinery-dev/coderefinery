/** Every string of the time section (Pen Kyuhw, storyboard v5 nXdrn). Owner: edit here. */
import type { FigureCopy } from "../../components/figure";
import { BENCHMARKS } from "../links";

export const copy = {
  title: "Review the findings. Run only the tests the change reaches.",
  columns: [
    { label: "for reviewers", body: "The checks that need no judgment run before anyone opens the diff. Reviewers read findings, not the raw diff." },
    { label: "for CI", body: "Each test's footprint says which lines it runs. On a pull request, only those tests and mutants run." },
  ],
  figures: [
    { value: "4.1 s", desc: "instead of 389.5 s · one changed function in flask, tests and mutation (1.1% of the full run)", source: { label: "benchmarks · 2026-12-06", href: BENCHMARKS } },
    { value: "1.0–5.7%", desc: "of the full mutation run, one-function change, six open-source repos", source: { label: "benchmarks · 2026-12-05/06", href: BENCHMARKS } },
  ] satisfies FigureCopy[],
  /** CI bars (README "CI bars"): the full run is 560 px; this change is 4.1 / 389.5 of it, rounded up to 6 px */
  bars: {
    full: { seconds: 389.5, label: (s: string) => `full run · ${s} s` },
    change: { seconds: 4.1, label: (s: string) => `this change · ${s} s` },
    width: 560,
    changeWidth: 6,
  },
} as const;
