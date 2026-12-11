/*
 * The funnel, top to bottom. A deal moves down a stage when the stage's
 * "move on when" is true of it. Each stage is stored in the CSV by its id,
 * so a name can change without touching the data.
 *
 * Deals that die or go quiet aren't a stage: they keep the stage they
 * reached and get a status instead (lost or parked), so the funnel shows
 * where they dropped out.
 */
export const STAGES = [
  { id: "suspected", name: "Suspected target", moveOnWhen: "Might fit, not checked yet" },
  { id: "qualified", name: "Qualified lead", moveOnWhen: "Fits the profile, worth contacting" },
  { id: "outreach", name: "Outreach sent", moveOnWhen: "Message or request sent" },
  { id: "connected", name: "Connected", moveOnWhen: "Accepted, replied or introduced" },
  { id: "conversation", name: "In conversation", moveOnWhen: "Replied twice or call booked" },
  { id: "bottleneck", name: "Bottleneck found", moveOnWhen: "Full PULL, willing to be pitched" },
  { id: "pitched", name: "Pitched, will try", moveOnWhen: "Saw it, agreed to try it" },
  { id: "pilot", name: "Pilot agreed", moveOnWhen: "Price agreed, go-live date set" },
  { id: "customer", name: "Full customer", moveOnWhen: "Live, churn would be weird" },
] as const;

export type StageId = (typeof STAGES)[number]["id"];

export const STATUSES = ["active", "parked", "lost"] as const;
export type Status = (typeof STATUSES)[number];

/** The stage's place in the funnel, 0 at the top; -1 if it isn't one. */
export function stageIndex(id: string): number {
  return STAGES.findIndex((s) => s.id === id);
}

export function stageName(id: string): string {
  return STAGES[stageIndex(id)]?.name ?? id;
}

/**
 * A stage from what someone typed or imported: its id or its name, in any
 * case ("Qualified lead", "qualified"). Undefined if it matches neither.
 */
export function findStage(value: string): StageId | undefined {
  const v = value.trim().toLowerCase();
  return STAGES.find((s) => s.id === v || s.name.toLowerCase() === v)?.id;
}

export function isStatus(value: string): value is Status {
  return (STATUSES as readonly string[]).includes(value);
}

/** A deal counts as overdue once its next step's date has passed. */
export function isOverdue(nextDue: string, today = new Date().toISOString().slice(0, 10)): boolean {
  return nextDue !== "" && nextDue < today;
}

/** Days an active deal can sit in one stage, with no next step, before it's flagged. */
export const STALE_DAYS = 21;

/**
 * Common reasons to disqualify a lead at each stage, offered as
 * suggestions (any reason can be typed). A company is only ever at the
 * first stage; people are at the rest.
 */
export const CHUTE_REASONS: Record<string, string[]> = {
  suspected: ["Too small", "Wrong sector", "Outside our regions", "Owned by a big group", "Do not contact", "No longer trading", "Duplicate"],
  qualified: ["Wrong person", "Left the company", "Company doesn’t fit", "No way to reach them"],
  outreach: ["No reply after follow-ups", "Declined to connect", "Wrong person"],
  connected: ["Not interested", "No reply", "Wrong person"],
  conversation: ["No real pain", "Not a priority", "No budget", "Wrong person"],
  bottleneck: ["Problem too small", "Solved another way", "No budget", "Timing"],
  pitched: ["Said no", "Price", "Timing", "Went with another option"],
  pilot: ["Pilot didn’t prove value", "Price", "Stalled", "Went with another option"],
  customer: ["Churned", "Company closed"],
};
