/** Every string of the trust section (Pen iJBc0, storyboard v5 nXdrn). Owner: edit here. */
import type { FigureCopy } from "../../components/figure";
import { BENCHMARKS, VALUE_ORACLE } from "../links";

export const copy = {
  title: "Measured, not judged. Here is how far to trust it.",
  figures: [
    { value: "81 of 92", desc: "oracle cases identical to Uncle Bob's tools; the 11 others are listed with reasons", source: { label: "README · Value oracle", href: VALUE_ORACLE } },
    { value: "6 of 34", desc: "hand-checked findings were false positives (17.6%)", source: { label: "benchmarks · 2026-12-06", href: BENCHMARKS }, hot: true },
    {
      value: "88%",
      desc: "median share of in-scope tests that caught no planted bug, six open-source repos",
      source: { label: "benchmarks", href: BENCHMARKS },
      caveat: "“In scope” means tests that can reach a sampled mutant. The samples are partial.",
    },
  ] satisfies FigureCopy[],
  limits: "Limits: no Windows build. Gradle, Mocha and node --test get no per-test footprints yet. Jest and Vitest pick whole test files.",
  radar: { text: "Mutation testing moved to Adopt on the Thoughtworks Technology Radar, November 2026.", href: "https://www.thoughtworks.com/radar/techniques/mutation-testing" },
} as const;
