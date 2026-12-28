import { h } from "../dom";

export interface RailStep {
  /** "1 · measure" */
  label: string;
}
export type SelectHow = "click" | "key";

export interface RailOpts {
  steps: readonly RailStep[];
  /** 1-based */
  active: number;
  /** accessible name of the rail */
  label: string;
  /**
   * tablist (the pinned walkthrough): buttons with a roving tabindex; ArrowLeft / ArrowRight / Home / End move focus
   * and call onSelect(k, "key"), a click / Enter / Space calls onSelect(k, "click"). nav (the stacked pages: settled,
   * narrow): an index, aria-current on the active step, a click calls onSelect(k, "click").
   */
  role?: "tablist" | "nav";
  /** id prefix: step k is `${id}-tab-k`, its panel `${id}-panel-k` (tablist only) */
  id?: string;
  onSelect?: (k: number, how: SelectHow) => void;
}

export interface RailApi {
  el: HTMLElement;
  setActive(k: number): void;
}

/**
 * Rail (README "Rail"): three equal steps on one hairline. Active: a 2 px molten top rule and a molten label; idle: the
 * 1 px seam and an ash label. It is the walkthrough's only navigation.
 */
export function Rail(o: RailOpts): RailApi {
  const role = o.role ?? "tablist";
  const n = o.steps.length;
  const buttons = o.steps.map((s, i) => {
    const b = h("button", { type: "button", class: "rail__step", "data-k": i + 1 }, h("span", { class: "rail__label" }, s.label));
    if (role === "tablist") {
      b.setAttribute("role", "tab");
      if (o.id) {
        b.id = `${o.id}-tab-${i + 1}`;
        b.setAttribute("aria-controls", `${o.id}-panel-${i + 1}`);
      }
    }
    b.addEventListener("click", () => o.onSelect?.(i + 1, "click"));
    return b;
  });
  const el: HTMLElement = h(role === "nav" ? "nav" : "div", { class: "rail", "aria-label": o.label }, ...buttons);
  if (role === "tablist") el.setAttribute("role", "tablist");

  const setActive = (k: number) => {
    buttons.forEach((b, i) => {
      const on = i + 1 === k;
      b.dataset.state = on ? "active" : "idle";
      if (role === "tablist") {
        b.setAttribute("aria-selected", String(on));
        b.tabIndex = i + 1 === Math.max(1, k) ? 0 : -1;
      } else if (on) b.setAttribute("aria-current", "step");
      else b.removeAttribute("aria-current");
    });
  };

  if (role === "tablist") {
    el.addEventListener("keydown", (ev) => {
      const e = ev as KeyboardEvent;
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (i < 0) return;
      let k = 0;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") k = ((i + 1) % n) + 1;
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") k = ((i - 1 + n) % n) + 1;
      else if (e.key === "Home") k = 1;
      else if (e.key === "End") k = n;
      if (!k) return;
      e.preventDefault();
      buttons[k - 1]!.focus({ preventScroll: true });
      o.onSelect?.(k, "key");
    });
  }

  setActive(o.active);
  return { el, setActive };
}
