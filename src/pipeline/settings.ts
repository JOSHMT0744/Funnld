import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { DIR, PipelineError, readText, serially } from "./store";
import { DEFAULT_SETTINGS, ICP_FIELDS, type Icp, type Settings } from "./targeting";

/*
 * The pipeline's settings (targeting.ts): the ideal customer profile and
 * targets, in settings.json beside the CSVs, written whole in one step
 * like the rest of the store.
 */

const FILE = path.join(DIR, "settings.json");

export async function readSettings(): Promise<Settings> {
  const text = await readText(FILE);
  if (!text) return DEFAULT_SETTINGS;
  const saved = JSON.parse(text) as Partial<Settings>;
  return {
    icp: { ...DEFAULT_SETTINGS.icp, ...saved.icp },
    dailyTarget: saved.dailyTarget ?? DEFAULT_SETTINGS.dailyTarget,
    weeklyResearch: saved.weeklyResearch ?? DEFAULT_SETTINGS.weeklyResearch,
  };
}

function whole(value: unknown, label: string, max: number): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > max) throw new PipelineError(`${label} must be a whole number from 1 to ${max}.`);
  return n;
}

/** Saves the settings given (any of them), checked; returns them all. */
export function saveSettings(input: { icp?: Partial<Record<string, unknown>>; dailyTarget?: unknown; weeklyResearch?: unknown }): Promise<Settings> {
  return serially(async () => {
    const now = await readSettings();
    const icp = { ...now.icp };
    for (const f of ICP_FIELDS) {
      const v = input.icp?.[f.key];
      if (v === undefined) continue;
      const s = String(v).trim();
      if (s.length > 3000) throw new PipelineError(`${f.label} is too long (at most 3000 characters).`);
      icp[f.key] = s;
    }
    const next: Settings = {
      icp: icp as Icp,
      dailyTarget: input.dailyTarget === undefined ? now.dailyTarget : whole(input.dailyTarget, "The daily target", 1000),
      weeklyResearch: input.weeklyResearch === undefined ? now.weeklyResearch : whole(input.weeklyResearch, "Companies a week", 1000),
    };
    await mkdir(DIR, { recursive: true });
    const tmp = `${FILE}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
    await writeFile(tmp, JSON.stringify(next, null, 2), "utf8");
    await rename(tmp, FILE);
    return next;
  });
}
