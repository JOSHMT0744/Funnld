import { isOverdue, STAGES, STALE_DAYS, stageIndex, stageName } from "./stages";
import type { Deal, PipelineEvent } from "./store";
import { RESEARCH_SOURCE } from "./targeting";

/*
 * Figures for the funnel, worked out from the two files: how many deals
 * are in each stage now, and how many of those that reached a stage went
 * on to the next one.
 */

/** The furthest stage each deal has ever reached, by its id. */
export function furthestReached(deals: Deal[], events: PipelineEvent[]): Map<string, number> {
  const furthest = new Map<string, number>();
  const reach = (id: string, stage: string) => {
    const i = stageIndex(stage);
    if (i >= 0 && i > (furthest.get(id) ?? -1)) furthest.set(id, i);
  };
  for (const e of events) if (e.type === "created" || e.type === "imported" || e.type === "moved") reach(e.deal_id, e.to);
  for (const d of deals) reach(d.id, d.stage);
  return furthest;
}

export type StageFigures = {
  /** Active leads in the stage now (for the first, companies none of whose people are active). */
  now: number;
  /** Leads disqualified at this stage (lost while in it): its chute. */
  out: number;
  /** Leads (still here, any status) that have ever reached it. */
  reached: number;
  /** Of those, the share that reached the next stage; undefined for the last stage or none reached. */
  onward?: number;
};

/**
 * The figures for each stage. The first stage holds companies and the rest
 * people, so a company counts as having gone on once it has anyone at it.
 */
export function stageFigures(deals: Deal[], events: PipelineEvent[]): StageFigures[] {
  const people = deals.filter((d) => d.kind === "person");
  const companies = deals.filter((d) => d.kind === "company");
  const here = new Set(people.map((d) => d.id));
  const furthest = [...furthestReached(people, events)].filter(([id]) => here.has(id)).map(([, i]) => i);
  const reached = STAGES.map((_, i) => (i === 0 ? companies.length : furthest.filter((f) => f >= i).length));
  const qualifiedCompanies = companies.filter((c) => people.some((p) => p.company_id === c.id)).length;
  return STAGES.map((s, i) => ({
    now: i === 0 ? waiting(deals).length : people.filter((d) => d.status === "active" && d.stage === s.id).length,
    out: (i === 0 ? companies : people).filter((d) => d.status === "lost" && d.stage === s.id).length,
    reached: reached[i],
    onward:
      i === 0
        ? companies.length
          ? qualifiedCompanies / companies.length
          : undefined
        : i < STAGES.length - 1 && reached[i] > 0
          ? reached[i + 1] / reached[i]
          : undefined,
  }));
}

/** Active companies still waiting to be qualified: none of their people is active. */
export function waiting(deals: Deal[]): Deal[] {
  const busy = new Set(deals.filter((d) => d.kind === "person" && d.status === "active").map((d) => d.company_id));
  return deals.filter((d) => d.kind === "company" && d.status === "active" && !busy.has(d.id));
}

export type LastAction = { at: string; text: string };

/**
 * The latest thing done with each lead, by its id, worded to show: a note,
 * a move or a status change. Editing the details only counts if nothing
 * else has happened since it was added.
 */
export function lastActions(events: PipelineEvent[]): Map<string, LastAction> {
  const last = new Map<string, LastAction>();
  const real = new Set<string>(); // leads with a note, move or status change so far
  for (const e of events) {
    if (e.type === "edited" && real.has(e.deal_id)) continue;
    if (e.type === "note" || e.type === "moved" || e.type === "status") real.add(e.deal_id);
    last.set(e.deal_id, { at: e.at, text: describeEvent(e) });
  }
  return last;
}

function firstLine(text: string): string {
  return text.split("\n")[0].slice(0, 140);
}

/** One event in a few words: a note's first line, or what changed. */
export function describeEvent(e: PipelineEvent): string {
  switch (e.type) {
    case "created":
      return "Added";
    case "imported":
      return "Imported";
    case "moved":
      return `Moved to ${stageName(e.to)}${e.note ? `: ${firstLine(e.note)}` : ""}`;
    case "status":
      // Lost is a lead disqualified: dropped out of the funnel at its stage.
      return `${e.to === "active" ? "Back to active" : e.to === "lost" ? "Disqualified" : `Marked ${e.to}`}${e.note ? `: ${firstLine(e.note)}` : ""}`;
    case "edited":
      // Only Keep on the board changes review on its own.
      if (e.to === "review") return "Kept in review";
      return `Changed ${e.to.split(" ").map((f) => f.replace(/_/g, " ")).join(", ")}`;
    case "note":
      return firstLine(e.note);
    default:
      return e.type;
  }
}

/** An active deal that's sat in one stage for STALE_DAYS with no next step. */
export function isStale(d: Deal, now = Date.now()): boolean {
  const since = Date.parse(d.stage_changed_at || d.created_at);
  return d.status === "active" && !d.next_due && !Number.isNaN(since) && now - since > STALE_DAYS * 86_400_000;
}

export function needsAttention(d: Deal): "overdue" | "stale" | undefined {
  if (d.status !== "active") return undefined;
  if (isOverdue(d.next_due)) return "overdue";
  if (isStale(d)) return "stale";
  return undefined;
}

/** Companies research added in the last seven days (targeting.ts marks them by source). */
export function researchThisWeek(deals: Deal[], events: PipelineEvent[], now = Date.now()): number {
  const weekAgo = new Date(now - 7 * 86_400_000).toISOString();
  const found = new Set(deals.filter((d) => d.kind === "company" && d.source === RESEARCH_SOURCE).map((d) => d.id));
  return events.filter((e) => e.type === "created" && e.at >= weekAgo && found.has(e.deal_id)).length;
}
