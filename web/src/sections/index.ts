import { hero } from "./hero";
import { why } from "./why";
import { habits } from "./habits";
import { walkthrough } from "./walkthrough";
import { gate } from "./gate";
import { time } from "./time";
import { setup } from "./setup";
import { trust } from "./trust";
import { close } from "./close";
import type { SectionDef } from "./types";

export type { SectionDef, MountOpts, HoldSpec, TrackViewport } from "./types";

/** Page order (v5, pen frame b1n0n). frame.html looks sections up by key. */
export const sections: readonly SectionDef[] = [hero, why, habits, walkthrough, gate, time, setup, trust, close];

export const sectionByKey = (key: string): SectionDef | undefined => sections.find((s) => s.key === key);
