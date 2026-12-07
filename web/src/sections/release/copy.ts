import type { CommandToken } from "../../components/command-box";

/**
 * release copy, as designed (pen vsae3). Open item: the design has no footer (confirm none, or add a minimal one).
 * The command is `npx skills add matheusAle/coderefinery`; `tokens` is how it is shown.
 */
export const copy = {
  eyebrow: "AFTER THE GATE  Merge",
  lines: ["Nothing passes the gate on opinion.", "Every verdict is a measurement your CI can repeat, and the gate fails only on what got worse."],
  command: "npx skills add matheusAle/coderefinery",
  tokens: [
    { text: "npx", tone: "symbol" },
    { text: "skills add" },
    { text: "matheusAle/coderefinery", tone: "value" },
  ] satisfies CommandToken[],
  caption: "checked by: your CI · measure → assay → refine",
} as const;
