/** Every string of the setup section (Pen unJ5z, storyboard v5 nXdrn). Owner: edit here. */
import type { TermLine } from "../../components/terminal";
import { CI } from "../links";

export const copy = {
  title: "One call per suite. Your repo stays as it is.",
  lead: "Nothing to discover and nothing to configure first. Name each suite and give it the command you already run.",
  /** the page's main action: the README's CI section (spec HsLYC) */
  action: { label: "Copy the CI workflow", href: CI },
  note: "For your agent: npx skills add coderefinery-dev/coderefinery",
  snippet: {
    label: "example CI layout: one job per suite, then one judgment",
    lines: [
      { text: "# one job per suite, in parallel", tone: "ash" },
      { text: "$ coderefinery measure --project services/api \\" },
      { text: "    --suite api-unit --kind unit \\" },
      { text: "    --base origin/main --affected --gate \\" },
      { text: "    -- uv run pytest tests/unit" },
      { text: "" },
      { text: "# then judge every suite as one", tone: "ash" },
      { text: "$ coderefinery store merge *.db --into head.db \\" },
      { text: "    --base origin/main --gate" },
    ] satisfies TermLine[],
    caption: "example layout · names are illustrative",
  },
  cache: "CI keeps one file, the store, in its own cache. The exit code is the gate.",
} as const;
