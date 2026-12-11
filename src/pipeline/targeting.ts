/*
 * Who the owner is looking for (the ideal customer profile), and the
 * numbers they aim for: messages a day, and new companies a week from research. Kept in
 * settings.json beside the CSVs (settings.ts); this file is the shape and
 * the research prompt made from it, with nothing server-only, so the
 * Targeting page can show the prompt as it's typed.
 */

export const ICP_FIELDS = [
  { key: "product", label: "What I sell", hint: "One or two lines: the product and what it does", rows: 2 },
  { key: "problem", label: "The problem it solves", hint: "The pain the buyer feels, in their words", rows: 2 },
  { key: "industries", label: "Industries", hint: "e.g. logistics, freight forwarding, 3PL warehousing", rows: 1 },
  { key: "size", label: "Company size", hint: "e.g. 50–500 employees, or a revenue range", rows: 1 },
  { key: "regions", label: "Regions", hint: "e.g. UK and Ireland", rows: 1 },
  { key: "signals", label: "Signs of a good fit", hint: "What makes one worth chasing: hiring for X, uses Y, just raised, growing fast…", rows: 3 },
  { key: "exclusions", label: "Leave out", hint: "Who not to add: too small, competitors, public sector…", rows: 2 },
  { key: "buyers", label: "Who to reach", hint: "Job titles of the people to talk to, best first", rows: 2 },
  { key: "good_examples", label: "Good examples", hint: "Companies that fit well (customers or ideal ones), with why", rows: 2 },
  { key: "bad_examples", label: "Bad examples", hint: "Companies that look right but aren't, with why", rows: 2 },
  { key: "notes", label: "Anything else", hint: "Other guidance for research", rows: 2 },
] as const;

export type IcpKey = (typeof ICP_FIELDS)[number]["key"];
export type Icp = Record<IcpKey, string>;

export type Settings = {
  icp: Icp;
  /** Outreach messages a day to aim for. */
  dailyTarget: number;
  /** New companies a week to aim for from research. */
  weeklyResearch: number;
};

export const DEFAULT_SETTINGS: Settings = {
  icp: Object.fromEntries(ICP_FIELDS.map((f) => [f.key, ""])) as Icp,
  dailyTarget: 30,
  weeklyResearch: 100,
};

/** The source research marks the companies it adds with. */
export const RESEARCH_SOURCE = "Claude research";

/** The profile as plain text, one labelled section per filled-in field. */
export function icpText(icp: Icp): string {
  const parts = ICP_FIELDS.filter((f) => icp[f.key]?.trim()).map((f) => `${f.label}:\n${icp[f.key].trim()}`);
  return parts.length ? parts.join("\n\n") : "(No profile filled in yet.)";
}

/**
 * The prompt for a research run, to paste into Claude with the Pipeline
 * connector on (or run as the connector's research_companies prompt):
 * find `count` new companies that fit the profile, skip ones already in
 * the pipeline, and add each with a fit score and the reason.
 */
export function researchPrompt(settings: Settings, count = Math.min(settings.weeklyResearch, 25)): string {
  return `Find ${count} new companies for my sales pipeline that match my ideal customer profile below. Use the Pipeline connector.

My ideal customer profile:

${icpText(settings.icp)}

How to do it:
1. Search the web widely (and research in depth where it helps) for companies that fit. Prefer ones showing the signs of a good fit, and leave out anything the profile says to leave out.
2. Before adding any, call check_companies with their names and websites, and drop the ones already in the pipeline (including lost and parked ones).
3. Add the rest with add_companies, each with:
   - name and website
   - fit: 1 to 5 (5 = clearly ideal), judged against the profile
   - fit_reason: one or two sentences on why, naming the evidence, with a source link
   - next_step: what to find out next, e.g. "Find the head of operations"
   They land in Suspected target marked "to review", for me to keep or reject.
4. Only add companies you're reasonably confident exist and fit (fit 3 or more). Quality over quantity: fewer good ones beat ${count} weak ones.
5. Finish with a short summary: how many you added, the best few and why, and any patterns worth changing in the profile.

Don't add people, and don't contact anyone.`;
}
