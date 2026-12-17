import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { CHANNELS, missingDetail } from "./channels";
import { CHUTE_REASONS, findStage, STAGES, STATUSES, stageIndex, stageName } from "./stages";
import { describeEvent, lastActions, needsAttention, researchThisWeek as countResearch, stageFigures, waiting, type LastAction } from "./stats";
import { CURRENCY, ownerName, pipelineTitle } from "./config";
import { readSettings } from "./settings";
import { icpText, RESEARCH_SOURCE, researchPrompt } from "./targeting";
import {
  addCompanies,
  addDeal,
  bringBack,
  disqualify,
  addNote,
  exportFile,
  findCompany,
  peopleAt,
  PipelineError,
  readDeals,
  readEvents,
  stepStage,
  updateDeal,
  type Deal,
  type DealInput,
} from "./store";

/*
 * The pipeline as MCP tools, for Claude (served at /pipeline/mcp,
 * app/(pipeline)/pipeline/mcp/route.ts). Everything goes through the same
 * store as the board, so the same checks apply and every change lands in
 * events.csv. There's no tool to delete a lead or to make share links:
 * those stay on the board.
 */

const STAGE_LIST = STAGES.map((s) => `${s.id} (${s.name}: move on when ${s.moveOnWhen.toLowerCase()})`).join("; ");

const json = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });

/** Runs a tool, turning a problem with the input into an error the model can read and fix. */
async function run(work: () => Promise<unknown>) {
  try {
    return json(await work());
  } catch (e) {
    if (e instanceof PipelineError) return { isError: true, content: [{ type: "text" as const, text: e.message }] };
    throw e;
  }
}

function daysIn(d: Deal): number {
  const t = Date.parse(d.stage_changed_at || d.created_at);
  return Number.isNaN(t) ? 0 : Math.floor((Date.now() - t) / 86_400_000);
}

/** A lead as the tools show it: the stage by name too, what happened last, and how it's doing. */
function brief(d: Deal, last?: LastAction) {
  return {
    id: d.id,
    kind: d.kind,
    name: d.name,
    ...(d.kind === "person" ? { company: d.company, company_id: d.company_id, role: d.role } : {}),
    stage: d.stage,
    stage_name: stageName(d.stage),
    status: d.status,
    last_action: last ? { what: last.text, at: last.at } : null,
    next_step: d.next_step,
    ...(d.kind === "person" ? { channel: d.channel || null, find_first: missingDetail(d) ?? null } : {}),
    next_due: d.next_due,
    ...(d.kind === "person" ? { value: d.value } : { fit: d.fit ? Number(d.fit) : null, fit_reason: d.fit_reason, review: d.review || null }),
    tags: d.tags,
    days_in_stage: daysIn(d),
    flag: needsAttention(d) ?? null,
  };
}

const text = {
  name: z.string(),
  company: z.string().describe("The company's name. An existing company is matched by name, any case; a new name adds the company"),
  role: z.string().describe("Their role or title"),
  email: z.string().describe("Email address, or empty to clear"),
  phone: z.string().describe("Phone number, or empty to clear"),
  linkedin: z.string().describe("LinkedIn profile URL"),
  address: z.string().describe("Postal address, for letters"),
  channel: z
    .enum(["", ...CHANNELS.map((c) => c.id)])
    .describe(
      "The best way to reach them for the next step (email, linkedin, phone or letter), or empty to clear. Each needs its contact detail: email, linkedin, phone or address",
    ),
  website: z.string().describe("The company's website"),
  source: z.string().describe("Where they came from, e.g. LinkedIn, intro, event"),
  next_step: z.string().describe("The next thing to do"),
  next_due: z.string().describe("When the next step is due, YYYY-MM-DD, or empty to clear"),
  value: z.string().describe(`Deal value in ${CURRENCY}, a plain number`),
  tags: z.string().describe("Comma-separated tags"),
  notes: z.string().describe("Standing notes (replaces what's there; to add a dated note use log_note)"),
  fit: z.number().int().min(1).max(5).describe("How well the company fits the target profile, 1 to 5 (5 = ideal)"),
  fit_reason: z.string().describe("Why it fits, in a sentence or two, naming the evidence and a source link"),
};

/** The fields given, as the store names them (linkedin and website are both its link). */
function fieldsFrom(input: Record<string, unknown>): DealInput {
  const out: Record<string, string> = {};
  for (const [k, raw] of Object.entries(input)) {
    const v = typeof raw === "number" ? String(raw) : raw;
    if (typeof v !== "string") continue;
    out[k === "linkedin" || k === "website" ? "link" : k] = v;
  }
  return out as DealInput;
}

async function lookup(id: string): Promise<{ deals: Deal[]; lead: Deal }> {
  const deals = await readDeals();
  const lead = deals.find((d) => d.id === id);
  if (!lead) throw new PipelineError(`There’s no lead ${id}. Use list_leads to find its id.`);
  return { deals, lead };
}

/** A fresh server with every tool, one per request (the endpoint keeps no sessions). */
export function pipelineServer(): McpServer {
  const owner = ownerName();
  const server = new McpServer(
    { name: "pipeline", title: pipelineTitle(), version: "2.0.0" },
    {
      instructions:
        `${owner ? `${owner}'s` : "The owner's"} sales pipeline. Leads are companies or people.` +
        " A company is a suspected target, the first stage, " +
        "and stays there; finding the right person at it qualifies it: add that person with add_person (naming the " +
        "company), and they start at Qualified lead. People then move down the funnel: " +
        STAGE_LIST +
        ". Any lead can be disqualified at any stage (the disqualify tool, with a reason): it keeps its stage and is marked lost. Parked leads keep their stage too. Each person has contact details (email, " +
        "phone, LinkedIn, postal address), a next step with the best way to reach them for it (channel: email, linkedin, phone or letter), standing notes and dated notes (log_note). " +
        "When a person's channel has no contact detail yet (find_first), finding it comes before the next step: look it up, then set it with update_lead. Use funnel_summary for an overview " +
        "and list_leads to find leads and their ids; every change is logged in the lead's history. To fill the top of " +
        "the funnel, read get_target_profile, look for companies that fit, check_companies to skip ones already here, " +
        `and add_companies with a fit score and reason: they wait for ${owner || "the owner"} to keep or reject them.`,
    },
  );

  server.registerTool(
    "funnel_summary",
    {
      title: "Funnel summary",
      description:
        "The funnel now: for each stage, its 'move on when' rule, how many are in it (companies waiting to be qualified for the first stage, active people after), how many were disqualified at it, how many ever reached it and the share that went on; plus totals, how many need a nudge (overdue next step, or stale), and how many active people still need the contact detail for their channel (list_leads find_first).",
      annotations: { readOnlyHint: true },
    },
    () =>
      run(async () => {
        const [deals, events] = await Promise.all([readDeals(), readEvents()]);
        const figures = stageFigures(deals, events);
        const active = deals.filter((d) => d.kind === "person" && d.status === "active");
        const targets = waiting(deals);
        return {
          stages: STAGES.map((s, i) => ({
            id: s.id,
            name: s.name,
            holds: i === 0 ? "companies" : "people",
            move_on_when: s.moveOnWhen,
            now: figures[i].now,
            disqualified_here: figures[i].out,
            ever_reached: figures[i].reached,
            went_on_pct: figures[i].onward === undefined ? null : Math.round(figures[i].onward! * 100),
          })),
          companies: deals.filter((d) => d.kind === "company").length,
          companies_waiting: targets.length,
          people_active: active.length,
          parked: deals.filter((d) => d.status === "parked").length,
          disqualified: deals.filter((d) => d.status === "lost").length,
          need_a_nudge: [...active, ...targets].filter((d) => needsAttention(d)).length,
          contact_to_find: active.filter((d) => missingDetail(d)).length,
          currency: CURRENCY,
          active_value: active.reduce((sum, d) => sum + (Number(d.value) || 0), 0),
        };
      }),
  );

  server.registerTool(
    "list_leads",
    {
      title: "List leads",
      description:
        "Companies and people, furthest down the funnel first, each with what happened last and the next step. Filter by kind, stage, company, status, those needing a nudge, people whose channel's contact detail is still to find, or a search over name, company, role, email, tags and source. Contact details, notes and history are left out: use get_lead for those.",
      inputSchema: {
        kind: z.enum(["company", "person"]).optional(),
        stage: z.string().optional().describe("A stage id or name"),
        company: z.string().optional().describe("Only people at this company (name or id)"),
        status: z.enum([...STATUSES, "all"]).optional().describe("Default active"),
        needs_nudge: z.boolean().optional().describe("Only active leads that are overdue or stale"),
        find_first: z
          .boolean()
          .optional()
          .describe("Only people whose channel's contact detail is missing (e.g. channel email but no email yet)"),
        search: z.string().optional(),
        limit: z.number().int().min(1).max(500).optional().describe("Default 100"),
      },
      annotations: { readOnlyHint: true },
    },
    ({ kind, stage, company, status = "active", needs_nudge, find_first, search, limit = 100 }) =>
      run(async () => {
        const stageId = stage ? findStage(stage) : undefined;
        if (stage && !stageId) throw new PipelineError(`“${stage}” isn’t a stage. Stages: ${STAGES.map((s) => s.id).join(", ")}.`);
        const [all, events] = await Promise.all([readDeals(), readEvents()]);
        const last = lastActions(events);
        const needle = search?.toLowerCase();
        const at = company?.toLowerCase();
        const leads = all
          .filter((d) => !kind || d.kind === kind)
          .filter((d) => status === "all" || d.status === status)
          .filter((d) => !stageId || d.stage === stageId)
          .filter((d) => !at || (d.kind === "person" && (d.company_id === company || d.company.toLowerCase() === at)))
          .filter((d) => !needs_nudge || needsAttention(d))
          .filter((d) => !find_first || missingDetail(d))
          .filter((d) => !needle || [d.name, d.company, d.role, d.email, d.tags, d.source].some((f) => f.toLowerCase().includes(needle)))
          .sort((a, b) => stageIndex(b.stage) - stageIndex(a.stage) || (a.next_due || "9999").localeCompare(b.next_due || "9999"));
        return { total: leads.length, leads: leads.slice(0, limit).map((d) => brief(d, last.get(d.id))) };
      }),
  );

  server.registerTool(
    "get_lead",
    {
      title: "Get a lead",
      description:
        "One lead in full. A person: contact details (email, phone, LinkedIn, postal address), standing notes, every dated note and the full history. A company: website, notes, history, and its people.",
      inputSchema: { id: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ id }) =>
      run(async () => {
        const { deals, lead } = await lookup(id);
        const events = await readEvents();
        const last = lastActions(events);
        const history = events
          .filter((e) => e.deal_id === id)
          .map((e) => ({ at: e.at, type: e.type, what: e.type === "note" ? "Note" : describeEvent({ ...e, note: "" }), ...(e.note ? { note: e.note } : {}) }));
        return {
          ...brief(lead, last.get(id)),
          ...(lead.kind === "person"
            ? { contact: { email: lead.email, phone: lead.phone, linkedin: lead.link, address: lead.address } }
            : { website: lead.link, people: peopleAt(deals, id).map((p) => brief(p, last.get(p.id))) }),
          source: lead.source,
          notes: lead.notes,
          created_at: lead.created_at,
          history,
        };
      }),
  );

  server.registerTool(
    "add_company",
    {
      title: "Add a company",
      description: "Adds a company as a suspected target (the first stage): somewhere that might fit, not checked yet.",
      inputSchema: {
        name: text.name.describe("The company's name"),
        website: text.website.optional(),
        source: text.source.optional(),
        fit: text.fit.optional(),
        fit_reason: text.fit_reason.optional(),
        next_step: text.next_step.optional(),
        next_due: text.next_due.optional(),
        tags: text.tags.optional(),
        notes: text.notes.optional(),
      },
    },
    (input) => run(async () => brief(await addDeal({ ...fieldsFrom(input), kind: "company" }))),
  );

  server.registerTool(
    "get_target_profile",
    {
      title: "Get the target profile",
      description:
        "The owner's ideal customer profile (what they sell, industries, size, regions, signs of a good fit, who to leave out, the buyers to reach, good and bad examples) and their targets: outreach messages a day and new companies a week from research. Read it before looking for companies.",
      annotations: { readOnlyHint: true },
    },
    () =>
      run(async () => {
        const settings = await readSettings();
        return {
          profile: icpText(settings.icp),
          fields: settings.icp,
          daily_outreach_target: settings.dailyTarget,
          weekly_research_target: settings.weeklyResearch,
          research_this_week: await researchThisWeek(),
        };
      }),
  );

  server.registerTool(
    "check_companies",
    {
      title: "Check companies against the pipeline",
      description:
        "Says which of these companies are already in the pipeline (matched by name, ignoring Ltd/Inc and the like, or by website domain), whatever their status, so research can skip them. Check before adding.",
      inputSchema: {
        companies: z
          .array(z.object({ name: z.string(), website: z.string().optional() }))
          .min(1)
          .max(200),
      },
      annotations: { readOnlyHint: true },
    },
    ({ companies }) =>
      run(async () => {
        const deals = await readDeals();
        return companies.map((c) => {
          const there = findCompany(deals, c.name, c.website ?? "");
          return there
            ? { name: c.name, in_pipeline: true, id: there.id, as: there.name, status: there.status, review: there.review || null }
            : { name: c.name, in_pipeline: false };
        });
      }),
  );

  server.registerTool(
    "add_companies",
    {
      title: "Add companies from research",
      description:
        "Adds up to 50 companies at once as suspected targets, marked to review (the owner keeps or rejects each on the board) and sourced as Claude research. Ones already in the pipeline, or with a problem, are skipped with the reason; the rest are added.",
      inputSchema: {
        companies: z
          .array(
            z.object({
              name: text.name.describe("The company's name"),
              website: text.website.optional(),
              fit: text.fit,
              fit_reason: text.fit_reason,
              next_step: text.next_step.optional(),
              tags: text.tags.optional(),
              notes: text.notes.optional(),
            }),
          )
          .min(1)
          .max(50),
      },
    },
    ({ companies }) =>
      run(async () => {
        const results = await addCompanies(companies.map((c) => ({ ...fieldsFrom(c), source: RESEARCH_SOURCE, review: "to_review" })));
        return {
          added: results.filter((r) => r.added).map((r) => ({ id: r.added!.id, name: r.name })),
          skipped: results.filter((r) => r.skipped).map((r) => ({ name: r.name, why: r.skipped })),
          research_this_week: await researchThisWeek(),
        };
      }),
  );

  server.registerTool(
    "add_person",
    {
      title: "Add a person",
      description:
        "Adds a person at a company, which qualifies the company. They start at Qualified lead unless a later stage is given. The company is matched by name, or added if it's new.",
      inputSchema: {
        name: text.name.describe("The person's name"),
        company: text.company,
        role: text.role.optional(),
        email: text.email.optional(),
        phone: text.phone.optional(),
        linkedin: text.linkedin.optional(),
        address: text.address.optional(),
        stage: z.string().optional().describe("A stage id or name after suspected; default qualified"),
        source: text.source.optional(),
        next_step: text.next_step.optional(),
        channel: text.channel.optional(),
        next_due: text.next_due.optional(),
        value: text.value.optional(),
        tags: text.tags.optional(),
        notes: text.notes.optional(),
      },
    },
    (input) => run(async () => brief(await addDeal({ ...fieldsFrom(input), kind: "person" }))),
  );

  server.registerTool(
    "update_lead",
    {
      title: "Update a lead",
      description:
        "Changes a company's or person's details (only the fields given). For a person, company moves them to another company (by name). To move a person along the funnel use move_stage; to park, lose or revive a lead use set_status; to add a dated note use log_note.",
      inputSchema: {
        id: z.string(),
        name: text.name.optional(),
        company: text.company.optional(),
        role: text.role.optional(),
        email: text.email.optional(),
        phone: text.phone.optional(),
        linkedin: text.linkedin.optional().describe("A person's LinkedIn profile URL"),
        address: text.address.optional(),
        website: text.website.optional().describe("A company's website"),
        source: text.source.optional(),
        next_step: text.next_step.optional(),
        channel: text.channel.optional(),
        next_due: text.next_due.optional(),
        value: text.value.optional(),
        tags: text.tags.optional(),
        notes: text.notes.optional(),
        fit: text.fit.optional().describe("A company's fit, 1 to 5"),
        fit_reason: text.fit_reason.optional(),
      },
    },
    ({ id, ...input }) =>
      run(async () => {
        const { lead } = await lookup(id);
        const fields = fieldsFrom(input);
        if (lead.kind === "company") {
          for (const k of ["company", "role", "email", "phone", "address", "channel", "value"] as const) {
            if (fields[k] !== undefined) throw new PipelineError(`A company has no ${k}; that belongs on its people.`);
          }
        }
        if (lead.kind === "person" && (fields.fit !== undefined || fields.fit_reason !== undefined)) {
          throw new PipelineError("Fit is scored on the company, not the person.");
        }
        return brief(await updateDeal(id, fields));
      }),
  );

  server.registerTool(
    "move_stage",
    {
      title: "Move a person",
      description:
        "Moves a person to another stage: one on (direction next), one back (direction back), or straight to a named stage. A note says why, and is kept with the move. Companies don't move: add a person to qualify one.",
      inputSchema: {
        id: z.string(),
        direction: z.enum(["next", "back"]).optional(),
        stage: z.string().optional().describe("A stage id or name, instead of direction"),
        note: z.string().optional(),
      },
    },
    ({ id, direction, stage, note = "" }) =>
      run(async () => {
        if (stage) {
          const { lead } = await lookup(id);
          if (lead.kind === "company") throw new PipelineError("A company doesn’t move: to qualify it, add a person at it with add_person.");
          return brief(await updateDeal(id, { stage }, note));
        }
        if (!direction) throw new PipelineError("Give a direction (next or back) or a stage.");
        return brief(await stepStage(id, direction === "next" ? 1 : -1, note));
      }),
  );

  server.registerTool(
    "set_status",
    {
      title: "Park, lose or revive a lead",
      description:
        "Sets a company's or person's status: lost (disqualified; prefer the disqualify tool, which asks why), parked (gone quiet, maybe later) or active again. It keeps its stage. A note says why.",
      inputSchema: { id: z.string(), status: z.enum(STATUSES), note: z.string().optional() },
    },
    ({ id, status, note = "" }) =>
      run(async () => {
        if (status !== "active") return brief(await updateDeal(id, { status }, note));
        // Back to active brings a dropped company back with its person.
        const [lead, ...also] = await bringBack(id);
        if (note) await addNote(id, note);
        return { ...brief(lead), ...(also.length ? { company_back_too: also[0].name } : {}) };
      }),
  );

  server.registerTool(
    "disqualify",
    {
      title: "Disqualify a lead",
      description:
        "Drops a company or person out of the funnel at the stage they're at (each stage has this chute), with the reason, which is kept in their history and shows on the board under 'Disqualified here'. For a person, with_company drops their company too, when the company itself doesn't fit; otherwise the company goes back to waiting for another person. Undo with set_status active. Common reasons by stage: " +
        Object.entries(CHUTE_REASONS)
          .map(([stage, reasons]) => `${stage}: ${reasons.join(", ")}`)
          .join("; ") +
        ".",
      inputSchema: {
        id: z.string(),
        reason: z.string().min(1).describe("Why, in a few words"),
        with_company: z.boolean().optional().describe("For a person: drop their company too"),
      },
    },
    ({ id, reason, with_company }) =>
      run(async () => {
        const dropped = await disqualify(id, reason, with_company ?? false);
        return { disqualified: dropped.map((d) => ({ id: d.id, name: d.name, kind: d.kind, at_stage: stageName(d.stage) })) };
      }),
  );

  server.registerTool(
    "log_note",
    {
      title: "Log a note",
      description:
        "Adds a dated note to a lead's notes (a call, a reply, a message sent, what was said), without changing anything else. It becomes their last action.",
      inputSchema: { id: z.string(), note: z.string() },
    },
    ({ id, note }) =>
      run(async () => {
        await addNote(id, note);
        return { ok: true };
      }),
  );

  server.registerTool(
    "export_csv",
    {
      title: "Export as CSV",
      description: "The raw CSV: deals.csv (every company and person, every field) or events.csv (the full history).",
      inputSchema: { file: z.enum(["deals", "events"]).optional().describe("Default deals") },
      annotations: { readOnlyHint: true },
    },
    async ({ file = "deals" }) => ({ content: [{ type: "text" as const, text: await exportFile(file) }] }),
  );

  server.registerPrompt(
    "research_companies",
    {
      title: "Research companies",
      description: "Find new companies that fit the owner's target profile and add them to the pipeline for review.",
      argsSchema: { count: z.string().optional().describe("How many to find (default 25)") },
    },
    async ({ count }) => {
      const settings = await readSettings();
      const n = Math.min(Math.max(Number(count) || 25, 1), 50);
      return { messages: [{ role: "user", content: { type: "text", text: researchPrompt(settings, n) } }] };
    },
  );

  return server;
}

/** Companies research has added in the last seven days. */
async function researchThisWeek(): Promise<number> {
  const [deals, events] = await Promise.all([readDeals(), readEvents()]);
  return countResearch(deals, events);
}
