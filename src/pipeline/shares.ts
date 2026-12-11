import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { DURATIONS, type Duration } from "./share-durations";
import { DIR, PipelineError, readText, serially } from "./store";

/*
 * Share links: a read-only view of the pipeline for someone without a
 * login (a cofounder, say), at /pipeline/s/<token>. Each link shows either the
 * whole funnel or one deal, with notes, values and contact links hidden
 * unless the owner chooses to show them, and lasts a day, a week, a month
 * or until revoked.
 *
 * Kept in shares.json beside the CSV files. Only a hash of each token is
 * stored, so the file never holds a working link: the link itself is shown
 * once, when it's made. Lost it? Revoke it and make another.
 */

export type ShareScope = "funnel" | "deal";

export type Share = {
  id: string;
  tokenHash: string;
  label: string;
  scope: ShareScope;
  /** The deal, when scope is "deal". */
  dealId: string;
  showNotes: boolean;
  showValues: boolean;
  showLinks: boolean;
  createdAt: string;
  /** "" if it lasts until revoked. */
  expiresAt: string;
  revokedAt: string;
  lastViewedAt: string;
  views: number;
};

export { DURATIONS, type Duration } from "./share-durations";

const FILE = path.join(DIR, "shares.json");

async function readAll(): Promise<Share[]> {
  const text = await readText(FILE);
  return text ? (JSON.parse(text) as Share[]) : [];
}

async function writeAll(shares: Share[]): Promise<void> {
  await mkdir(DIR, { recursive: true });
  const tmp = `${FILE}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(tmp, JSON.stringify(shares, null, 2) + "\n", "utf8");
  await rename(tmp, FILE);
}

function hash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Whether a link still works: not revoked and not run out. */
export function isLive(s: Share, now = Date.now()): boolean {
  return !s.revokedAt && (!s.expiresAt || Date.parse(s.expiresAt) > now);
}

/** Every link, newest first. */
export async function listShares(): Promise<Share[]> {
  return (await readAll()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export type NewShare = {
  label: string;
  scope: ShareScope;
  dealId?: string;
  duration: Duration;
  showNotes: boolean;
  showValues: boolean;
  showLinks: boolean;
};

/** Makes a link. The token is returned only here; only its hash is kept. */
export function createShare(input: NewShare): Promise<{ share: Share; token: string }> {
  return serially(async () => {
    const label = input.label.trim().replace(/\s+/g, " ").slice(0, 80);
    if (input.scope !== "funnel" && input.scope !== "deal") throw new PipelineError("Choose what to share.");
    if (input.scope === "deal" && !input.dealId) throw new PipelineError("Choose the deal to share.");
    const duration = DURATIONS[input.duration];
    if (!duration) throw new PipelineError("Choose how long the link lasts.");

    const now = new Date();
    const token = randomBytes(24).toString("base64url");
    const share: Share = {
      id: `s_${randomBytes(5).toString("hex")}`,
      tokenHash: hash(token),
      label: label || (input.scope === "funnel" ? "Funnel" : "Deal"),
      scope: input.scope,
      dealId: input.scope === "deal" ? input.dealId! : "",
      showNotes: input.showNotes,
      showValues: input.showValues,
      showLinks: input.showLinks,
      createdAt: now.toISOString(),
      expiresAt: duration.days ? new Date(now.getTime() + duration.days * 86_400_000).toISOString() : "",
      revokedAt: "",
      lastViewedAt: "",
      views: 0,
    };
    // Links that ended (revoked or run out) over 30 days ago are cleared out.
    const cutoff = now.getTime() - 30 * 86_400_000;
    const ended = (x: Share) => Date.parse(x.revokedAt || x.expiresAt) || Infinity;
    const kept = (await readAll()).filter((x) => isLive(x) || ended(x) > cutoff);
    await writeAll([...kept, share]);
    return { share, token };
  });
}

export function revokeShare(id: string): Promise<void> {
  return serially(async () => {
    const shares = await readAll();
    const s = shares.find((x) => x.id === id);
    if (!s) throw new PipelineError("There’s no such link.");
    if (!s.revokedAt) s.revokedAt = new Date().toISOString();
    await writeAll(shares);
  });
}

/** The live link a token opens, if any. */
export async function findShare(token: string): Promise<Share | undefined> {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return undefined;
  const h = hash(token);
  const s = (await readAll()).find((x) => x.tokenHash === h);
  return s && isLive(s) ? s : undefined;
}

/** Counts a view of a link and notes when. */
export function recordView(id: string): Promise<void> {
  return serially(async () => {
    const shares = await readAll();
    const s = shares.find((x) => x.id === id);
    if (!s) return;
    s.views += 1;
    s.lastViewedAt = new Date().toISOString();
    await writeAll(shares);
  });
}
