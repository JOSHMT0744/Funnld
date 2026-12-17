import "server-only";
import { randomBytes } from "node:crypto";
import { appendFile, copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { CHANNELS, findChannel } from "./channels";
import { parseCsvRecords, toCsv } from "./csv";
import { STAGES, findStage, isStatus, stageIndex, type StageId, type Status } from "./stages";

/*
 * The pipeline's data: two CSV files in one folder, PIPELINE_DATA_DIR
 * (./data by default; /app/data in the container, a Docker volume that
 * deploys keep).
 *
 *   deals.csv   the funnel now, one row per lead: a company or a person
 *   events.csv  what happened, oldest first, only ever added to: each deal
 *               created, moved, parked or lost, edited and noted
 *
 * Writes go one at a time (a queue in this process, the only one that
 * writes) and replace deals.csv in one step, by writing a new file next to
 * it and renaming it over the old one, so a crash mid-write never leaves
 * half a file. The files are small enough to read whole on every request.
 *
 * A lead is one of two kinds. A company is a suspected target: it always
 * sits in the funnel's first stage. A person is someone at a company, and
 * starts at Qualified lead, the stage after; finding the right person at a
 * company is what qualifies it. A person names their company (company,
 * with its id in company_id), and a company can have any number of people.
 * Once one of them is active, the company has moved on, so it no longer
 * counts in the first stage.
 */

export const DEAL_COLUMNS = [
  "id",
  "kind",
  "name",
  "company_id",
  "company",
  "role",
  "email",
  "phone",
  "link",
  "address",
  "source",
  "stage",
  "status",
  "next_step",
  "channel",
  "next_due",
  "value",
  "tags",
  "notes",
  "fit",
  "fit_reason",
  "review",
  "created_at",
  "stage_changed_at",
  "updated_at",
] as const;

export const EVENT_COLUMNS = ["at", "deal_id", "type", "from", "to", "note"] as const;

export const KINDS = ["company", "person"] as const;
export type Kind = (typeof KINDS)[number];

export type Deal = Record<(typeof DEAL_COLUMNS)[number], string> & { kind: Kind; stage: StageId; status: Status };

/** Where people start: the stage after Suspected target. */
export const FIRST_PERSON_STAGE: StageId = "qualified";
export type PipelineEvent = Record<(typeof EVENT_COLUMNS)[number], string>;
export type EventType = "created" | "moved" | "status" | "edited" | "note" | "deleted" | "imported";

/** The fields someone can set on a deal; the rest are kept by the store. */
export const EDITABLE = [
  "name",
  "company",
  "role",
  "email",
  "phone",
  "link",
  "address",
  "source",
  "stage",
  "status",
  "next_step",
  "channel",
  "next_due",
  "value",
  "tags",
  "notes",
  "fit",
  "fit_reason",
  "review",
] as const;
export type DealInput = Partial<Record<(typeof EDITABLE)[number], string>>;

/** A problem with what was asked for, worded to be shown as it is. */
export class PipelineError extends Error {}

export const DIR = process.env.PIPELINE_DATA_DIR || path.join(process.cwd(), "data");
const DEALS = path.join(DIR, "deals.csv");
const EVENTS = path.join(DIR, "events.csv");
const BACKUPS = path.join(DIR, "backups");

// ---------------------------------------------------------------- reading

export async function readText(file: string): Promise<string> {
  try {
    return await readFile(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw e;
  }
}

function toDeal(r: Record<string, string>): Deal {
  const d = Object.fromEntries(DEAL_COLUMNS.map((c) => [c, r[c] ?? ""])) as Deal;
  const stage = findStage(d.stage);
  // Rows from before there were kinds: a suspected target was a company.
  d.kind = isKind(d.kind) ? d.kind : !stage || stage === "suspected" ? "company" : "person";
  d.stage = d.kind === "company" ? "suspected" : stage && stage !== "suspected" ? stage : FIRST_PERSON_STAGE;
  d.status = isStatus(d.status) ? d.status : "active";
  if (d.kind === "company") {
    // These belong on a company's people.
    d.company = "";
    d.company_id = "";
    d.channel = "";
    d.address = "";
  }
  return d;
}

export function isKind(value: string): value is Kind {
  return (KINDS as readonly string[]).includes(value);
}

/** What to call a lead in messages: "company" or "person". */
function noun(d: Deal): string {
  return d.kind;
}

export async function readDeals(): Promise<Deal[]> {
  return parseCsvRecords(await readText(DEALS)).records.map(toDeal);
}

export async function getDeal(id: string): Promise<Deal | undefined> {
  return (await readDeals()).find((d) => d.id === id);
}

/** Every event, oldest first, or only one deal's. */
export async function readEvents(dealId?: string): Promise<PipelineEvent[]> {
  const { records } = parseCsvRecords(await readText(EVENTS));
  const events = records.map((r) => Object.fromEntries(EVENT_COLUMNS.map((c) => [c, r[c] ?? ""])) as PipelineEvent);
  return dealId ? events.filter((e) => e.deal_id === dealId) : events;
}

/** The files as they are on disk, for download (header only if there's nothing yet). */
export async function exportFile(which: "deals" | "events"): Promise<string> {
  const text = await readText(which === "deals" ? DEALS : EVENTS);
  return text || toCsv([which === "deals" ? DEAL_COLUMNS : EVENT_COLUMNS]);
}

// ---------------------------------------------------------------- writing

// One write at a time. Kept on globalThis so a module loaded twice (as can
// happen in development) still shares one queue.
const queue = globalThis as unknown as { pipelineQueue?: Promise<unknown> };

export function serially<T>(work: () => Promise<T>): Promise<T> {
  const next = (queue.pipelineQueue ?? Promise.resolve()).then(work, work);
  queue.pipelineQueue = next.catch(() => undefined);
  return next;
}

async function writeDeals(deals: Deal[]): Promise<void> {
  await mkdir(DIR, { recursive: true });
  const tmp = `${DEALS}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(tmp, toCsv([DEAL_COLUMNS, ...deals.map((d) => DEAL_COLUMNS.map((c) => d[c]))]), "utf8");
  await rename(tmp, DEALS);
}

async function appendEvents(events: PipelineEvent[]): Promise<void> {
  if (events.length === 0) return;
  await mkdir(DIR, { recursive: true });
  const fresh = (await readText(EVENTS)) === "";
  const rows = events.map((e) => EVENT_COLUMNS.map((c) => e[c]));
  await appendFile(EVENTS, toCsv(fresh ? [EVENT_COLUMNS, ...rows] : rows), "utf8");
}

function event(type: EventType, dealId: string, at: string, from = "", to = "", note = ""): PipelineEvent {
  return { at, deal_id: dealId, type, from, to, note };
}

/** Copies both files into backups/, named by the time and why. */
async function backup(reason: string): Promise<void> {
  await mkdir(BACKUPS, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  for (const file of [DEALS, EVENTS]) {
    if ((await readText(file)) === "") continue;
    await copyFile(file, path.join(BACKUPS, `${stamp}-${reason}-${path.basename(file)}`));
  }
}

function newId(): string {
  // 8 characters from a 32-letter alphabet with no look-alikes.
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  return "d_" + Array.from(randomBytes(8), (b) => alphabet[b % alphabet.length]).join("");
}

// ---------------------------------------------------------------- checking input

const LIMITS: Record<(typeof EDITABLE)[number], number> = {
  name: 120,
  company: 120,
  role: 120,
  email: 200,
  phone: 40,
  link: 500,
  address: 300,
  source: 80,
  stage: 40,
  status: 10,
  next_step: 200,
  channel: 10,
  next_due: 10,
  value: 20,
  tags: 200,
  notes: 5000,
  fit: 1,
  fit_reason: 1000,
  review: 10,
};

/** A company found by research waits for the owner to keep or reject it. */
export const REVIEWS = ["", "to_review", "kept"] as const;

/**
 * What someone sent for a deal, checked and tidied: trimmed, within its
 * length, a real stage and status, the date as YYYY-MM-DD, the value a
 * plain number (currency signs, commas and spaces dropped), the link a web address
 * (so it is safe to make into a link), and the channel one of channels.ts.
 * Only the fields given are returned.
 */
export function cleanInput(input: DealInput): DealInput {
  const out: DealInput = {};
  for (const key of EDITABLE) {
    const raw = input[key];
    if (raw === undefined) continue;
    let v = String(raw).trim();
    if (key !== "notes") v = v.replace(/\s+/g, " ");
    if (v.length > LIMITS[key]) throw new PipelineError(`${label(key)} is too long (at most ${LIMITS[key]} characters).`);

    if (key === "stage") {
      const stage = findStage(v);
      if (!stage) throw new PipelineError(`“${v}” isn’t a stage.`);
      v = stage;
    } else if (key === "status") {
      v = v.toLowerCase() || "active";
      if (!isStatus(v)) throw new PipelineError(`Status must be active, parked or lost, not “${v}”.`);
    } else if (key === "next_due" && v !== "") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) {
        throw new PipelineError(`Next due must be a date like 2026-12-31, not “${v}”.`);
      }
    } else if (key === "value" && v !== "") {
      const n = v.replace(/[\p{Sc},\s]/gu, "");
      if (!/^\d+(\.\d+)?$/.test(n)) throw new PipelineError(`Value must be a number, not “${v}”.`);
      v = n;
    } else if (key === "email" && v !== "") {
      v = v.toLowerCase();
      if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v)) throw new PipelineError(`“${v}” isn’t an email address.`);
    } else if (key === "phone" && v !== "") {
      if (!/^\+?[\d\s().-]{5,}$/.test(v)) throw new PipelineError(`“${v}” isn’t a phone number.`);
    } else if (key === "link" && v !== "") {
      if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
      try {
        new URL(v);
      } catch {
        throw new PipelineError(`“${v}” isn’t a web address.`);
      }
    } else if (key === "channel" && v !== "") {
      const channel = findChannel(v);
      if (!channel)
        throw new PipelineError(`The way to reach them must be ${CHANNELS.map((c) => c.name).join(", ")} or empty, not “${v}”.`);
      v = channel;
    } else if (key === "fit" && v !== "") {
      if (!/^[1-5]$/.test(v)) throw new PipelineError(`Fit must be a whole number from 1 to 5, not “${v}”.`);
    } else if (key === "review") {
      v = v.toLowerCase().replace(/[\s-]+/g, "_");
      if (!(REVIEWS as readonly string[]).includes(v)) throw new PipelineError(`Review must be to_review, kept or empty, not “${v}”.`);
    } else if (key === "tags") {
      v = v
        .split(/[,;]/)
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
        .join(", ");
    }
    out[key] = v;
  }
  return out;
}

function label(key: string): string {
  return key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, " ");
}

// ---------------------------------------------------------------- changes

/**
 * Checks a lead's stage against its kind: a company is always a suspected
 * target, and a person is never one.
 */
function checkStage(d: Deal, asked?: string): void {
  if (!asked) return;
  if (d.kind === "company" && asked !== "suspected") {
    throw new PipelineError("A company stays a suspected target. To qualify it, add a person at it.");
  }
  if (d.kind === "person" && asked === "suspected") {
    throw new PipelineError("People start at Qualified lead; the suspected target is their company.");
  }
}

/**
 * Finds the company a person names, by id or by name (any case), adding it
 * as a new suspected target if there's none yet. Returns its id and name,
 * or empty strings for no company. Changes `deals` in place and adds to
 * `events` if it adds one.
 */
function resolveCompany(deals: Deal[], events: PipelineEvent[], name: string, id: string, now: string) {
  if (id) {
    const c = deals.find((d) => d.id === id && d.kind === "company");
    if (!c) throw new PipelineError(`There’s no company ${id}.`);
    return { company_id: c.id, company: c.name };
  }
  const n = name.trim();
  if (!n) return { company_id: "", company: "" };
  const found = findCompany(deals, n);
  if (found) return { company_id: found.id, company: found.name };
  const c = toDeal({ id: newId(), kind: "company", name: n, status: "active", created_at: now, stage_changed_at: now, updated_at: now });
  deals.push(c);
  events.push(event("created", c.id, now, "", c.stage));
  return { company_id: c.id, company: c.name };
}

export type NewLead = DealInput & { kind?: string; company_id?: string };

/** A company's name reduced for matching: case, punctuation and Ltd, Inc and the like dropped. */
export function companyKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the|ltd|limited|inc|incorporated|llc|llp|plc|gmbh|co|corp|corporation|company|group|holdings)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A website's domain without www, or "" if it isn't one. */
export function domainOf(link: string): string {
  if (!link.trim()) return "";
  try {
    return new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

/** The company already here with this name or website, if any (whatever its status). */
export function findCompany(deals: Deal[], name: string, link = ""): Deal | undefined {
  const key = companyKey(name);
  const domain = domainOf(link);
  return deals.find(
    (d) => d.kind === "company" && ((key !== "" && companyKey(d.name) === key) || (domain !== "" && domainOf(d.link) === domain)),
  );
}

function already(c: Deal): PipelineError {
  return new PipelineError(`${c.name} is already in the pipeline (${c.id}${c.status !== "active" ? `, ${c.status}` : ""}).`);
}

/**
 * A new lead. A company goes in as a suspected target; a person at
 * Qualified lead unless a later stage is given, at the company they name
 * (added first if it's new).
 */
export function addDeal(input: NewLead): Promise<Deal> {
  return serially(async () => {
    const kind = input.kind ?? "person";
    if (!isKind(kind)) throw new PipelineError(`A lead is a company or a person, not “${kind}”.`);
    const fields = cleanInput(input);
    if (!fields.name) throw new PipelineError(`A ${kind} needs a name.`);
    const now = new Date().toISOString();
    const deals = await readDeals();
    const events: PipelineEvent[] = [];
    const base = { kind, id: newId(), status: "active", created_at: now, stage_changed_at: now, updated_at: now };
    const draft = toDeal({ ...base, ...fields, stage: fields.stage ?? (kind === "company" ? "suspected" : FIRST_PERSON_STAGE) });
    checkStage(draft, fields.stage);
    if (kind === "company") {
      const there = findCompany(deals, draft.name, draft.link);
      if (there) throw already(there);
    }
    let deal = draft;
    if (kind === "person") {
      deal = toDeal({ ...draft, ...resolveCompany(deals, events, fields.company ?? "", input.company_id ?? "", now) });
    }
    deals.push(deal);
    events.push(event("created", deal.id, now, "", deal.stage));
    await writeDeals(deals);
    await appendEvents(events);
    return deal;
  });
}

/**
 * Drops a lead out of the funnel at the stage it's at (a chute): marked
 * lost, with the reason kept in its history. For a person, `withCompany`
 * drops their company too, when the company itself is the reason; without
 * it the company goes back to waiting for another person. Returns what was
 * dropped.
 */
export async function disqualify(id: string, reason: string, withCompany = false): Promise<Deal[]> {
  const why = reason.trim();
  if (!why) throw new PipelineError("Give a reason for disqualifying.");
  if (why.length > 300) throw new PipelineError("Keep the reason under 300 characters.");
  const lead = (await readDeals()).find((d) => d.id === id);
  if (!lead) throw new PipelineError(`There’s no lead ${id}.`);
  if (lead.status === "lost") throw new PipelineError(`${lead.name} is already disqualified.`);
  const dropped = [await updateDeal(id, { status: "lost" }, why)];
  if (withCompany && lead.kind === "person" && lead.company_id) {
    const company = (await readDeals()).find((d) => d.id === lead.company_id);
    if (company && company.status !== "lost") {
      dropped.push(await updateDeal(company.id, { status: "lost" }, `${why} (found at ${lead.name})`));
    }
  }
  return dropped;
}

/**
 * Brings a disqualified or parked lead back into the funnel where it was;
 * a person's company comes back too if it was dropped (with them, or
 * since), as they can't be active at a company that isn't.
 */
export async function bringBack(id: string): Promise<Deal[]> {
  const back = [await updateDeal(id, { status: "active" })];
  const lead = back[0];
  if (lead.kind === "person" && lead.company_id) {
    const company = (await readDeals()).find((d) => d.id === lead.company_id);
    if (company && company.status !== "active") back.push(await updateDeal(company.id, { status: "active" }, `With ${lead.name}`));
  }
  return back;
}

export type BatchResult = { name: string; added?: Deal; skipped?: string };

/**
 * Adds several companies in one go (for research runs). Each is checked
 * on its own: one already here, or with a problem, is skipped with the
 * reason, and the rest are added.
 */
export function addCompanies(inputs: DealInput[]): Promise<BatchResult[]> {
  return serially(async () => {
    if (inputs.length > 100) throw new PipelineError("Add at most 100 companies at a time.");
    const deals = await readDeals();
    const events: PipelineEvent[] = [];
    const now = new Date().toISOString();
    const results: BatchResult[] = inputs.map((input) => {
      const name = String(input.name ?? "").trim();
      try {
        const fields = cleanInput(input);
        if (!fields.name) throw new PipelineError("A company needs a name.");
        if (fields.stage && fields.stage !== "suspected") throw new PipelineError("A company is always a suspected target.");
        const deal = toDeal({ ...fields, kind: "company", id: newId(), status: "active", created_at: now, stage_changed_at: now, updated_at: now });
        const there = findCompany(deals, deal.name, deal.link);
        if (there) throw already(there);
        deals.push(deal);
        events.push(event("created", deal.id, now, "", deal.stage));
        return { name: deal.name, added: deal };
      } catch (e) {
        if (!(e instanceof PipelineError)) throw e;
        return { name, skipped: e.message };
      }
    });
    if (events.length) {
      await writeDeals(deals);
      await appendEvents(events);
    }
    return results;
  });
}

/**
 * Changes a lead. A new stage or status is logged as its own event (with
 * the note, if one is given); other changes as one "edited" event naming
 * the fields. A person's company is changed by name, like adding one; a
 * company's new name is passed on to its people.
 */
export function updateDeal(id: string, input: DealInput, note = ""): Promise<Deal> {
  return serially(async () => {
    const fields = cleanInput(input);
    const deals = await readDeals();
    const i = deals.findIndex((d) => d.id === id);
    if (i < 0) throw new PipelineError(`There’s no lead ${id}.`);

    const before = deals[i];
    if (fields.name === "") throw new PipelineError(`A ${noun(before)} needs a name.`);
    checkStage(before, fields.stage);
    const now = new Date().toISOString();
    const events: PipelineEvent[] = [];
    let after = toDeal({ ...before, ...fields, updated_at: now });
    if (before.kind === "person" && fields.company !== undefined && fields.company.toLowerCase() !== before.company.toLowerCase()) {
      after = toDeal({ ...after, ...resolveCompany(deals, events, fields.company, "", now) });
    }
    note = note.trim().slice(0, 2000);

    if (after.stage !== before.stage) {
      after.stage_changed_at = now;
      events.push(event("moved", id, now, before.stage, after.stage, note));
      note = "";
    }
    if (after.status !== before.status) {
      events.push(event("status", id, now, before.status, after.status, note));
      note = "";
    }
    const edited = EDITABLE.filter((k) => k !== "stage" && k !== "status" && after[k] !== before[k]);
    if (edited.length) events.push(event("edited", id, now, "", edited.join(" "), ""));
    if (note) events.push(event("note", id, now, "", "", note));
    if (events.length === 0) return before;

    deals[deals.indexOf(before)] = after;
    if (after.kind === "company" && after.name !== before.name) {
      for (const d of deals) if (d.company_id === after.id) d.company = after.name;
    }
    await writeDeals(deals);
    await appendEvents(events);
    return after;
  });
}

/** One stage down the funnel (+1) or back up it (-1), for a person. */
export async function stepStage(id: string, by: 1 | -1, note = ""): Promise<Deal> {
  const deal = await getDeal(id);
  if (!deal) throw new PipelineError(`There’s no lead ${id}.`);
  if (deal.kind === "company") throw new PipelineError("A company doesn’t move: to qualify it, add a person at it.");
  const next = STAGES[stageIndex(deal.stage) + by];
  if (!next) throw new PipelineError("They’re already a full customer.");
  if (next.id === "suspected") throw new PipelineError("Qualified lead is where people start.");
  return updateDeal(id, { stage: next.id }, note);
}

export function addNote(id: string, note: string): Promise<Deal> {
  if (!note.trim()) throw new PipelineError("The note is empty.");
  return updateDeal(id, {}, note);
}

/** A company's people. */
export function peopleAt(deals: Deal[], companyId: string): Deal[] {
  return deals.filter((d) => d.kind === "person" && d.company_id === companyId);
}

/**
 * Takes a lead out of the funnel. Its events stay, with a "deleted" one
 * added. A company's people stay too, still naming it, but no longer
 * linked to it.
 */
export function deleteDeal(id: string): Promise<void> {
  return serially(async () => {
    const deals = await readDeals();
    const deal = deals.find((d) => d.id === id);
    if (!deal) throw new PipelineError(`There’s no lead ${id}.`);
    await backup("delete");
    for (const d of deals) if (d.company_id === id) d.company_id = "";
    await writeDeals(deals.filter((d) => d.id !== id));
    await appendEvents([event("deleted", id, new Date().toISOString(), deal.stage, "", deal.name)]);
  });
}

// ---------------------------------------------------------------- import

export type ImportMode = "merge" | "replace";

export type ImportPlan = {
  /** Rows that will become new deals. */
  added: number;
  /** Rows that will change a deal already here (matched by id). */
  updated: number;
  /** Rows the same as the deal already here. */
  unchanged: number;
  /** Deals here that a replace would remove. */
  removed: number;
  /** What's wrong, by row (row 2 is the first after the header). */
  errors: string[];
  /** Columns that aren't fields and will be ignored. */
  ignored: string[];
};

type Planned = { plan: ImportPlan; rows: { id?: string; fields: NewLead }[] };

function planImport(text: string, existing: Deal[]): Planned {
  const { header, records } = parseCsvRecords(text);
  const plan: ImportPlan = { added: 0, updated: 0, unchanged: 0, removed: 0, errors: [], ignored: [] };
  const known = new Set<string>([...DEAL_COLUMNS]);
  plan.ignored = header.filter((h) => h && !known.has(h));
  if (!header.includes("name")) {
    plan.errors.push("There’s no “name” column; it’s the one column every row needs.");
    return { plan, rows: [] };
  }

  const byId = new Map(existing.map((d) => [d.id, d]));
  const seen = new Set<string>();
  const rows: Planned["rows"] = [];
  records.forEach((r, n) => {
    const where = `Row ${n + 2}`;
    try {
      const given: DealInput = {};
      for (const k of EDITABLE) if (header.includes(k)) given[k] = r[k];
      if (given.status === "") delete given.status;
      if (given.stage === "") delete given.stage;
      const fields: NewLead = cleanInput(given);
      if (!fields.name) throw new PipelineError("it has no name.");
      if (r.kind) {
        const kind = r.kind.trim().toLowerCase();
        if (!isKind(kind)) throw new PipelineError(`kind must be company or person, not “${r.kind}”.`);
        fields.kind = kind;
      }
      const id = r.id && byId.has(r.id) ? r.id : undefined;
      if (id && seen.has(id)) throw new PipelineError(`deal ${id} appears twice.`);
      if (id) {
        seen.add(id);
        const d = byId.get(id)!;
        const same = Object.entries(fields).every(([k, v]) => d[k as keyof Deal] === v);
        if (same) plan.unchanged++;
        else plan.updated++;
      } else {
        plan.added++;
      }
      rows.push({ id, fields });
    } catch (e) {
      if (!(e instanceof PipelineError)) throw e;
      plan.errors.push(`${where}: ${e.message.replace(/^./, (c) => c.toLowerCase())}`);
    }
  });
  plan.removed = existing.filter((d) => !seen.has(d.id)).length;
  return { plan, rows };
}

/** What importing this CSV would do, without doing it. */
export async function previewImport(text: string): Promise<ImportPlan> {
  return planImport(text, await readDeals()).plan;
}

/**
 * Imports a CSV. Rows whose id is a deal here update it; the rest are
 * added. "replace" also removes the deals the CSV leaves out. Nothing is
 * written if any row has a problem. The files are backed up first.
 */
export function importDeals(text: string, mode: ImportMode): Promise<ImportPlan> {
  return serially(async () => {
    const existing = await readDeals();
    const { plan, rows } = planImport(text, existing);
    if (plan.errors.length) return plan;

    await backup(`import-${mode}`);
    const now = new Date().toISOString();
    const byId = new Map(existing.map((d) => [d.id, d]));
    const keep = mode === "merge" ? new Map(byId) : new Map<string, Deal>();
    const events: PipelineEvent[] = [];

    for (const { id, fields } of rows) {
      const before = id ? byId.get(id) : undefined;
      if (before) {
        const after = toDeal({ ...before, ...fields });
        const changed = EDITABLE.some((k) => after[k] !== before[k]);
        if (changed) after.updated_at = now;
        if (after.stage !== before.stage) {
          after.stage_changed_at = now;
          events.push(event("moved", before.id, now, before.stage, after.stage, "import"));
        }
        if (after.status !== before.status) events.push(event("status", before.id, now, before.status, after.status, "import"));
        keep.set(before.id, after);
      } else {
        const deal = toDeal({ ...fields, id: newId(), created_at: now, stage_changed_at: now, updated_at: now });
        events.push(event("imported", deal.id, now, "", deal.stage));
        keep.set(deal.id, deal);
      }
    }
    // Link each person to their company by name, adding companies not here yet.
    const all = [...keep.values()];
    for (const d of all) {
      if (d.kind !== "person" || !d.company || all.some((c) => c.id === d.company_id && c.kind === "company")) continue;
      const linked: PipelineEvent[] = [];
      Object.assign(d, resolveCompany(all, linked, d.company, "", now));
      for (const e of linked) events.push({ ...e, type: "imported" });
    }
    for (const d of all) keep.set(d.id, d);
    if (mode === "replace") {
      for (const d of existing) if (!keep.has(d.id)) events.push(event("deleted", d.id, now, d.stage, "", d.name));
    }

    await writeDeals([...keep.values()]);
    await appendEvents(events);
    return plan;
  });
}
