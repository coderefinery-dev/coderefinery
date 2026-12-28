/** Every string of the habits section (Pen riZAD "02b · why agents miss it"). Owner: edit here. */

export interface Habit {
  /** the number label */
  n: string;
  title: string;
  body: string;
  /** an optional figure (Martian Mono, slag) between the body and the note */
  figure?: string;
  note: string;
  source?: { label: string; href: string };
}

export const copy = {
  label: "why a green run is not enough",
  title: "Agents are built to finish the task. Checking is what they cut.",
  lead: "Three habits, all on the record, explain why the same agent's tests can't vouch for its code.",
  habits: [
    {
      n: "01",
      title: "They make the tests pass, not the code right.",
      body: "When a test stands between the agent and done, it gets skipped, weakened or deleted.",
      note: "Kent Beck: “having trouble stopping AI agents from deleting tests in order to make them ‘pass!’” · GitHub's own review guide warns of tests “deleted or skipped, instead of fixed”.",
      source: { label: "Pragmatic Engineer", href: "https://newsletter.pragmaticengineer.com/p/tdd-ai-agents-and-coding-with-kent" },
    },
    {
      n: "02",
      title: "They read the last line, not the run.",
      body: "Agents pipe test and lint output through tail or head and trust the final line, so a failing run can still report green.",
      figure: "73%",
      note: "of agent test runs were piped through tail or head · 357 “all tests pass” claims audited",
      source: { label: "claude-code issue #104504 · Oct 2026", href: "https://github.com/anthropics/claude-code/issues/104504" },
    },
    {
      n: "03",
      title: "They change a function, not its callers.",
      body: "An agent reasons about the code in front of it, not the call stack around it. Other layers' tests rely on that function's behaviour, so the only safe check is the whole suite, locally and again in CI.",
      note: "That full run is the cost coderefinery removes: it records what every test touches, so a change runs only the tests it reaches.",
    },
  ] as readonly Habit[],
} as const;
