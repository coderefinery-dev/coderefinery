/** Every string of the close (Pen Mv8UZ, storyboard v5 nXdrn). Owner: edit here. */
import { CI, DOCS, INSTALL, REPO } from "../links";

export const copy = {
  title: "Nothing merges on opinion.",
  lead: "Every verdict is a measurement your CI can repeat, and the gate fails only on what got worse.",
  action: { label: "Add it to CI", href: CI },
  command: INSTALL,
  note: "One static Go binary. No account, no server; your measurements stay in your CI cache.",
  /** the footer: docs (the README until docs exist) and github; no other links */
  footer: { label: "footer", links: [{ label: "docs", href: DOCS }, { label: "github", href: REPO }] },
} as const;
