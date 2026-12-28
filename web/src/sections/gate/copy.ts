/** Every string of the gate (Pen xWPqD, storyboard v5 nXdrn). Owner: edit here. */
import type { TermLine } from "../../components/terminal";

export const copy = {
  title: "A change is judged against main, not against perfection.",
  lead: "The gate asks one question: does this change make things worse than its base branch? Old debt never blocks. Every fix becomes the floor for the next change.",
  ratchet: {
    label: "example ratchet: main's floor across four pull requests",
    lines: [
      { text: "before  main   290 functions at CRAP ≥ 10" },
      { text: "PR #1  adds parse2() CRAP 14  FAIL  new offender", tone: "fail" },
      { text: "PR #2  splits load()          PASS  floor: 288", tone: "pass" },
      { text: "PR #4  accepts render()       PASS  decision recorded", tone: "pass" },
      { text: "after   main   288 · next PR held to 288" },
    ] satisfies TermLine[],
    /** the FAIL row (its lamp flares) and the floor row (its first figure steps down from `from` to `to`) */
    failRow: 1,
    floorRow: 4,
    floor: { from: 290, to: 288 },
    caption: "example · illustrative",
  },
  body: "When a finding is the right call, a person accepts it on the record, with a reason and an expiry date, reviewed in the PR like code.",
  command: '$ coderefinery decide accept … --why "…" --expires 2027-03-01',
  note: "The agent skill never accepts a finding without the user's say-so. CI never writes decisions.",
} as const;
