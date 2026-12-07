import type { Level } from "../../components/level-tag";
import type { Tok } from "../../components/code-panel";

/**
 * setup copy, as designed (pen aM08f). Open items: the monorepo is an illustrative example (the design has no
 * 'example' label), and the flags shown (--affected, --gate, --kind, store merge, --into) must match the release the site
 * launches with (see the section agent's report: which exist in the CLI today).
 */
export const copy = {
  headline: ["One call per suite.", "Your repo stays as it is."],
  lead: "No discovery, nothing to configure first. Name each suite and pass the command you already run. measure wraps vitest, jest, pytest, go test, mvn, gradle, cargo and nextest.",
  columns: ["project", "suite", "level", "command"],
  suites: [
    { project: "apps/web", suite: "web", level: "unit", word: "UNIT", command: "npx vitest run" },
    { project: "services/api", suite: "api-unit", level: "unit", word: "UNIT", command: "uv run pytest tests/unit" },
    { project: "services/api", suite: "api-int", level: "integration", word: "INTEGRATION", command: "uv run pytest tests/integration" },
    { project: "services/billing", suite: "billing", level: "unit", word: "UNIT", command: "go test ./..." },
    { project: ".", suite: "e2e", level: "e2e", word: "E2E", command: "npx jest --selectProjects e2e" },
  ] satisfies { project: string; suite: string; level: Level; word: string; command: string }[],
  levels: [
    { level: "unit", word: "UNIT", text: "Coverage per function, CRAP and mutants." },
    { level: "integration", word: "INTEGRATION", text: "Counts toward coverage and kills; refine shows what only it reaches." },
    { level: "e2e", word: "E2E", text: "Stored apart. Never lowers CRAP, never mutated." },
  ] satisfies { level: Level; word: string; text: string }[],
  ci: {
    file: ".github/workflows/quality.yml",
    tag: "CI",
    lines: [
      [["# one job per suite, in parallel", "ash"]],
      [["- run: ", "ash"], ["coderefinery ", "chalk"], ["measure ", "molten"], ["--project ", "symbol"], ["services/api ", "value"], ["\\", "ash"]],
      [["        --suite ", "symbol"], ["api-unit ", "value"], ["--kind ", "symbol"], ["unit ", "value"], ["\\", "ash"]],
      [["        --base ", "symbol"], ["origin/main ", "value"], ["--affected --gate ", "symbol"], ["\\", "ash"]],
      [["        -- ", "ash"], ["uv run pytest tests/unit", "chalk"]],
      [],
      [["# then judge every suite as one", "ash"]],
      [["- run: ", "ash"], ["coderefinery ", "chalk"], ["store merge ", "molten"], ["*.db ", "value"], ["--into ", "symbol"], ["head.db ", "value"], ["\\", "ash"]],
      [["        --base ", "symbol"], ["origin/main ", "value"], ["--gate", "symbol"]],
    ] satisfies Tok[][],
    facts: [
      { flag: "--affected", text: "runs only the tests whose footprints touch the change" },
      { flag: "--gate", text: "fails only on what got worse than main" },
      { flag: "store merge", text: "judges parallel jobs as one repo" },
    ],
  },
} as const;
