import { h } from "../dom";

export interface CommandToken {
  text: string;
  /** symbol = command word (blue), value = package / path (green); none = chalk */
  tone?: "symbol" | "value";
}

export interface CommandBoxOpts {
  /** the text that is copied */
  command: string;
  prompt?: string;
  /**
   * stamp: the install tag (hero, release): molten 2 px outline, title, command block, rule, note. Primary proximity
   * effect. Its border is the box itself (`drawBox(el)` it, content is `.cmd__body`).
   */
  variant?: "stamp";
  /** stamp: the command as shown, line by line (default: the command on one line after the prompt) */
  lines?: readonly (readonly CommandToken[])[];
  /** stamp: small label above the block */
  title?: string;
  /** stamp: the sentence under the rule (no rule, no note when absent) */
  note?: string;
  /** stamp: the compact stamp (release): less padding, smaller command */
  compact?: boolean;
}

function token(t: CommandToken): HTMLElement {
  return h("span", { class: `cmd__tok${t.tone ? ` cmd__tok--${t.tone}` : ""}` }, t.text);
}

/** copy -> "copied" for 1.5 s; sets `data-copied` on `el`. */
function wireCopy(el: HTMLElement, trigger: HTMLElement, label: HTMLElement, text: string, idle: string): void {
  let timer: number | undefined;
  trigger.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* clipboard unavailable (insecure context): still show the state */
    }
    label.textContent = "copied";
    el.dataset.copied = "1";
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      label.textContent = idle;
      delete el.dataset.copied;
    }, 1500);
  });
}

/** `$ command  copy` box (default), or the install stamp (`variant: "stamp"`). Click copies. */
export function CommandBox(opts: CommandBoxOpts): HTMLElement {
  if (opts.variant === "stamp") return Stamp(opts);
  const copy = h("button", { class: "cmd__copy", type: "button", "aria-label": "copy command" }, "copy");
  const el = h(
    "div",
    { class: "cmd", "data-proximity": "secondary" },
    h("span", { class: "cmd__prompt", "aria-hidden": "true" }, opts.prompt ?? "$"),
    h("code", { class: "cmd__command" }, opts.command),
    copy,
  );
  wireCopy(el, copy, copy, opts.command, "copy");
  return el;
}

function Stamp(opts: CommandBoxOpts): HTMLElement {
  const lines = opts.lines ?? [[{ text: opts.command }]];
  const copied = h("span", { class: "cmd__copied", "aria-live": "polite" });
  const block = h(
    "button",
    { class: "cmd__block", type: "button", "aria-label": `copy: ${opts.command}` },
    ...lines.map((line, i) =>
      h("code", { class: "cmd__line", "data-first": i === 0 ? "" : undefined }, i === 0 ? h("span", { class: "cmd__tok cmd__prompt", "aria-hidden": "true" }, opts.prompt ?? "$") : null, ...line.map(token)),
    ),
    copied,
  );
  const body = h(
    "div",
    { class: "cmd__body" },
    opts.title ? h("p", { class: "cmd__title" }, opts.title) : null,
    block,
    opts.note ? h("i", { class: "cmd__rule", "aria-hidden": "true" }) : null,
    opts.note ? h("p", { class: "cmd__note" }, opts.note) : null,
  );
  const el = h("div", { class: "cmd cmd--stamp", "data-proximity": "primary", "data-compact": opts.compact ? "" : undefined }, body);
  wireCopy(el, block, copied, opts.command, "");
  return el;
}
