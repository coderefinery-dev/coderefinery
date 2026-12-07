import { hero } from "./hero";
import { inspection } from "./inspection";
import { answer } from "./answer";
import { steps } from "./steps";
import { impact } from "./impact";
import { setup } from "./setup";
import { legacy } from "./legacy";
import { release } from "./release";
import type { SectionDef } from "./types";

export type { SectionDef, MountOpts, HoldSpec, TrackViewport } from "./types";

/** Page order (v4, pen frame NWno5). frame.html looks sections up by key. */
export const sections: readonly SectionDef[] = [hero, inspection, answer, steps, impact, setup, legacy, release];

export const sectionByKey = (key: string): SectionDef | undefined => sections.find((s) => s.key === key);
