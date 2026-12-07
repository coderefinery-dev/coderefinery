import { SVG_NS } from "../dom";
import { isSettled } from "./settled";

export interface SpeedCounterOpts {
  /** force the final state immediately (also implied by global settled / reduced motion) */
  settled?: boolean;
  /** called once every digit has landed (light the lamp here) */
  onLand?: () => void;
  /** total flight time of the slowest digit, ms */
  durationMs?: number;
  /** max sideways travel of a digit, in em */
  travelEm?: number;
  /** max horizontal blur (px stdDeviation) at peak velocity */
  maxBlur?: number;
}

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const velocity = (t: number) => 3 * (1 - t) ** 2; // d/dt of easeOutCubic

let filterSeq = 0;

/**
 * Speed counter for figures that matter. Final text is whatever `el` already contains (or `data-final`).
 * Mid-flight each digit slides sideways toward its value at its own speed, smeared by a horizontal blur
 * proportional to velocity, cycling through digits; sign, separators and unit never move. Lands sharp.
 * Plays once. Settled / reduced motion: final value immediately. Returns play() (idempotent) so the
 * caller decides when (e.g. on entry via IntersectionObserver, or by scroll progress).
 */
export function speedCounter(el: HTMLElement, opts: SpeedCounterOpts = {}): { play: () => Promise<void> } {
  const final = el.dataset.final ?? el.textContent ?? "";
  el.dataset.final = final;
  const done = () => {
    el.textContent = final;
    el.removeAttribute("aria-label");
    opts.onLand?.();
  };
  if (isSettled(opts.settled)) {
    done();
    return { play: () => Promise.resolve() };
  }

  const duration = opts.durationMs ?? 1100;
  const travel = opts.travelEm ?? 0.9;
  const maxBlur = opts.maxBlur ?? 7;
  el.setAttribute("aria-label", final);
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.style.position = "absolute";
  el.textContent = "";
  el.append(svg);
  const digits: { span: HTMLElement; target: string; blur: SVGFEGaussianBlurElement; dur: number; delay: number }[] = [];
  for (const ch of final) {
    const span = document.createElement("span");
    span.textContent = ch;
    span.setAttribute("aria-hidden", "true");
    if (/\d/.test(ch)) {
      const id = `sc-blur-${filterSeq++}`;
      const f = document.createElementNS(SVG_NS, "filter");
      f.setAttribute("id", id);
      f.setAttribute("x", "-50%");
      f.setAttribute("width", "200%");
      const b = document.createElementNS(SVG_NS, "feGaussianBlur");
      b.setAttribute("stdDeviation", "0 0");
      f.append(b);
      svg.append(f);
      span.style.display = "inline-block";
      span.style.filter = `url(#${id})`;
      digits.push({ span, target: ch, blur: b, dur: duration * (0.55 + Math.random() * 0.45), delay: Math.random() * 120 });
    }
    el.append(span);
  }

  let started: Promise<void> | undefined;
  const play = () =>
    (started ??= new Promise<void>((resolve) => {
      const dir = digits.map(() => (Math.random() < 0.5 ? -1 : 1));
      const t0 = performance.now();
      const frame = (now: number) => {
        let running = false;
        digits.forEach((d, i) => {
          const t = Math.min(1, Math.max(0, (now - t0 - d.delay) / d.dur));
          if (t >= 1) {
            d.span.textContent = d.target;
            d.span.style.transform = "";
            d.span.style.filter = "";
            return;
          }
          running = true;
          const x = (1 - easeOutCubic(t)) * travel * dir[i]!;
          d.span.style.transform = `translateX(${x}em)`;
          d.blur.setAttribute("stdDeviation", `${(velocity(t) / 3) * maxBlur} 0`);
          if (t > 0 && Math.random() < 0.5) d.span.textContent = String(Math.floor(Math.random() * 10));
        });
        if (running) requestAnimationFrame(frame);
        else {
          svg.remove();
          done();
          resolve();
        }
      };
      requestAnimationFrame(frame);
    }));
  return { play };
}
