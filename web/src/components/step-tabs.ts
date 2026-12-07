import "../styles/components/step-tabs.css";
import { h } from "../dom";
import { Beam } from "../motion/beam";

/**
 * StepTabs (spec Q8GK0x): numbered tabs in one rail. Each tab: number (Martian 13) + state (the command until the
 * reader has passed it, then 'done') + title (Chakra 17). States: upcoming (ash), active (chalk title, molten number,
 * the beam above it), done (ash rule, chalk number, label 'done'). The beam (molten 3 px) sits on the top hairline;
 * `setBeam(from, to)` places it between two tab positions (0 = the left edge of tab 1, n = the right edge of the last).
 *
 * `role: "tablist"` (the pinned stage): buttons with roving tabindex; ArrowLeft / ArrowRight / Home / End move focus
 * and call onSelect(k, "key"); click / Enter / Space call onSelect(k, "click"). `role: "nav"` (the stacked reduced
 * motion page): one row per step, aria-current on the active one, every click calls onSelect(k, "click").
 * Proximity glow on every tab (data-proximity="secondary"), without the magnet pull (data-magnet="off").
 */
export interface StepTab {
  num: string;
  key: string;
  title: string;
}
export type SelectHow = "click" | "key";
export interface StepTabsOpts {
  tabs: readonly StepTab[];
  /** 1-based; 0 = none active yet */
  active: number;
  doneLabel: string;
  label: string;
  role?: "tablist" | "nav";
  /** id prefix: tab k is `${id}-tab-k`, its panel `${id}-panel-k` (tablist only) */
  id?: string;
  onSelect?: (k: number, how: SelectHow) => void;
}
export interface StepTabsApi {
  el: HTMLElement;
  setActive(k: number): void;
  setBeam(from: number, to: number): void;
  setGlow(on: boolean): void;
}

export function StepTabs(o: StepTabsOpts): StepTabsApi {
  const role = o.role ?? "tablist";
  const n = o.tabs.length;
  const keys: HTMLElement[] = [];
  const buttons = o.tabs.map((t, i) => {
    const key = h("span", { class: "tabs__key" }, t.key);
    keys.push(key);
    const b = h(
      "button",
      { type: "button", class: "tabs__tab", "data-proximity": "secondary", "data-magnet": "off", "data-k": i + 1 },
      h("span", { class: "tabs__meta" }, h("span", { class: "tabs__num" }, t.num), key),
      h("span", { class: "tabs__title" }, t.title),
    );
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
  // the top hairline, one segment per tab (outside the buttons: their proximity magnet makes them layers)
  const rules = o.tabs.map(() => h("i", { class: "tabs__rule", "aria-hidden": "true" }));
  const beam = Beam({ className: "tabs__beam" });
  const el: HTMLElement = h(
    role === "nav" ? "nav" : "div",
    { class: "tabs", "aria-label": o.label },
    ...buttons,
    h("span", { class: "tabs__rail", "aria-hidden": "true" }, ...rules),
    beam,
  );
  el.style.setProperty("--tab-n", String(n));
  if (role === "tablist") el.setAttribute("role", "tablist");
  else el.dataset.nav = "";

  const setActive = (k: number) => {
    buttons.forEach((b, i) => {
      const s = i + 1 < k ? "done" : i + 1 === k ? "active" : "upcoming";
      b.dataset.state = s;
      rules[i]!.dataset.state = s;
      // the last tab never reads 'done' (05 reads 'CI')
      keys[i]!.textContent = s === "done" && i < n - 1 ? o.doneLabel : o.tabs[i]!.key;
      if (role === "tablist") {
        b.setAttribute("aria-selected", String(i + 1 === k));
        b.tabIndex = i + 1 === Math.max(1, k) ? 0 : -1;
      } else if (i + 1 === k) b.setAttribute("aria-current", "step");
      else b.removeAttribute("aria-current");
    });
  };
  let lastBeam = "";
  const setBeam = (from: number, to: number) => {
    const w = Math.max(0, to - from);
    const v = `${from.toFixed(4)} ${w.toFixed(4)}`;
    if (v === lastBeam) return;
    lastBeam = v;
    // the beam is one tab wide: translate in its own width (%), scaleX in tab widths; origin left
    beam.style.translate = `${(from * 100).toFixed(3)}% -0.5px`;
    beam.style.scale = `${w.toFixed(4)} 1`;
  };

  if (role === "tablist") {
    el.addEventListener("keydown", (e) => {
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
  setBeam(Math.max(0, o.active - 1), o.active > 0 ? o.active : 0);
  return { el, setActive, setBeam, setGlow: (on) => el.toggleAttribute("data-glow", on) };
}
