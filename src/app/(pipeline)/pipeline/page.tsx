import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireOwner } from "@/pipeline/auth";
import { readSettings } from "@/pipeline/settings";
import { STAGES, stageIndex } from "@/pipeline/stages";
import { lastActions, needsAttention, waiting } from "@/pipeline/stats";
import { type Deal, readDeals, readEvents } from "@/pipeline/store";
import { logout, review, revive, step } from "./actions";
import Chute from "./chute";
import DealRow, { ChuteGroup, CompanyGroup } from "./deal-row";
import FolderTree from "./folder-tree";
import Funnel, { type Level } from "./funnel";
import Header from "./header";
import OutreachGrid from "./outreach-grid";
import { figure, money, small } from "./ui";

export const metadata: Metadata = { title: "Board" };

/*
 * The board: outreach a day along the top, then the funnel as a centred
 * pyramid. Clicking a level opens its folder in place (funnel.tsx):
 * Suspected target holds companies, and each stage after it people, filed
 * by company. Parked and disqualified leads have folders of their own under the
 * pyramid. Everything here depends on the request (the session and the data
 * as it is now), so it streams in behind a placeholder.
 */
export default function BoardPage() {
  return (
    <>
      <Header />
      <Suspense fallback={<p className={`${small} text-black/55`}>Loading…</p>}>
        <Board />
      </Suspense>
    </>
  );
}

// The soonest next step first, then the longest waiting.
function byUrgency(a: Deal, b: Deal): number {
  return (
    (a.next_due || "9999").localeCompare(b.next_due || "9999") ||
    (a.stage_changed_at || "").localeCompare(b.stage_changed_at || "")
  );
}

async function Board() {
  await requireOwner();
  const [all, events, settings] = await Promise.all([readDeals(), readEvents(), readSettings()]);
  const deals = all.sort(byUrgency);
  const last = lastActions(events);
  const people = deals.filter((d) => d.kind === "person");
  const active = people.filter((d) => d.status === "active");
  // Companies research found and not yet reviewed first, best fit first.
  const targets = waiting(deals).sort(
    (a, b) => Number(b.review === "to_review") - Number(a.review === "to_review") || (Number(b.fit) || 0) - (Number(a.fit) || 0),
  );
  const nudge = [...active, ...targets].filter((d) => needsAttention(d)).length;
  const activeValue = active.reduce((sum, d) => sum + (Number(d.value) || 0), 0);

  const person = (d: Deal, extra: { showStage?: boolean; showCompany?: boolean } = {}) => (
    <DealRow
      key={d.id}
      deal={d}
      last={last.get(d.id)}
      href={`/pipeline/deals/${d.id}`}
      {...extra}
      actions={
        d.status !== "active" ? (
          <ReviveButton id={d.id} />
        ) : (
        <>
          <StepButton id={d.id} by={-1} disabled={stageIndex(d.stage) <= 1} label="Back a stage" />
          <StepButton id={d.id} by={1} disabled={stageIndex(d.stage) >= STAGES.length - 1} label="On a stage" />
          <Chute id={d.id} stage={d.stage} name={d.name} company={d.company_id ? d.company : undefined} />
        </>
        )
      }
    />
  );
  const company = (d: Deal, extra: { showStage?: boolean } = {}) => (
    <DealRow
      key={d.id}
      deal={d}
      last={last.get(d.id)}
      href={`/pipeline/deals/${d.id}`}
      {...extra}
      actions={
        d.status !== "active" ? (
          <ReviveButton id={d.id} />
        ) : d.review === "to_review" ? (
          <>
            <ReviewButton id={d.id} decision="keep" />
            <ReviewButton id={d.id} decision="reject" />
          </>
        ) : (
          <>
            <Link
              href={`/pipeline/new?kind=person&company=${d.id}`}
              title="Add the person to talk to here, which qualifies the company"
              className="border border-black/35 px-[calc(var(--grid)*0.25)] text-[#282828] transition-colors hover:bg-black/5"
            >
              + Person
            </Link>
            <Chute id={d.id} stage={d.stage} name={d.name} />
          </>
        )
      }
    />
  );

  // People in a stage, each company a folder of its own.
  const byCompany = (list: Deal[]) => {
    const groups = new Map<string, Deal[]>();
    for (const d of list) groups.set(d.company_id || `name:${d.company}`, [...(groups.get(d.company_id || `name:${d.company}`) ?? []), d]);
    return [...groups.entries()].map(([key, here]) => (
      <CompanyGroup
        key={key}
        name={here[0].company || "No company"}
        href={here[0].company_id ? `/pipeline/deals/${here[0].company_id}` : undefined}
        people={here.length}
        tree={<FolderTree items={here.map((d) => person(d))} />}
      />
    ));
  };

  // Each level's chute: who was disqualified at it, newest first.
  const lost = deals.filter((d) => d.status === "lost").sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const outAt = (stage: string, kind: "company" | "person") => lost.filter((d) => d.stage === stage && d.kind === kind);
  const chute = (here: Deal[]) =>
    here.length ? (
      <ChuteGroup
        key="chute"
        count={here.length}
        tree={<FolderTree items={here.map((d) => (d.kind === "person" ? person(d, { showCompany: true }) : company(d)))} />}
      />
    ) : null;

  const levels: Level[] = STAGES.map((s, i) => {
    if (i === 0) {
      const out = outAt(s.id, "company");
      return {
        id: s.id,
        name: s.name,
        count: targets.length,
        out: out.length,
        folder: (
          <FolderTree
            items={[...targets.map((d) => company(d)), chute(out)].filter(Boolean)}
            empty="No companies waiting."
            footer={
              <Link href="/pipeline/new?kind=company" className="text-black/50 hover:text-[#282828]">
                + Add a company
              </Link>
            }
          />
        ),
      };
    }
    const here = active.filter((d) => d.stage === s.id);
    const out = outAt(s.id, "person");
    return {
      id: s.id,
      name: s.name,
      count: here.length,
      out: out.length,
      folder: (
        <FolderTree
          items={[...byCompany(here), chute(out)].filter(Boolean)}
          footer={
            <Link href={`/pipeline/new?kind=person&stage=${s.id}`} className="text-black/50 hover:text-[#282828]">
              + Add a person here
            </Link>
          }
        />
      ),
    };
  });
  const side: Level[] = (["parked", "lost"] as const).map((status) => {
    const here = deals.filter((d) => d.status === status);
    return {
      id: status,
      name: status === "parked" ? "Parked" : "Disqualified",
      count: here.length,
      folder: (
        <FolderTree
          items={here.map((d) => (d.kind === "person" ? person(d, { showStage: true, showCompany: true }) : company(d, { showStage: true })))}
          empty="None."
        />
      ),
    };
  });

  const summary = (
    <p className={`${small} text-center text-black/55`}>
      <span className={figure}>{targets.length}</span> {targets.length === 1 ? "company" : "companies"} to qualify ·{" "}
      <span className={figure}>{active.length}</span> {active.length === 1 ? "person" : "people"} active
      {activeValue > 0 && (
        <>
          {" "}
          · <span className={figure}>{money(activeValue)}</span> in play
        </>
      )}
      {nudge > 0 && (
        <>
          {" "}
          · <span className={`${figure} text-[var(--theme)]`}>{nudge}</span>{" "}
          <span className="text-[var(--theme)]">need a nudge</span>
        </>
      )}
      {deals.length === 0 && (
        <>
          {" "}
          · Nothing here yet: open Suspected target to add a company.
        </>
      )}
    </p>
  );

  return (
    <div className="flex flex-col gap-[calc(var(--grid)*1.5)]">
      <OutreachGrid events={events} target={settings.dailyTarget} />
      <nav aria-label="Tools" className={`${small} flex flex-wrap justify-center gap-x-[var(--grid)] text-black/55`}>
        {/* A download, so a plain link rather than client-side navigation. */}
        <a href="/pipeline/export?file=deals" className="hover:text-[#282828]">
          Export
        </a>
        <Link href="/pipeline/shares" className="hover:text-[#282828]">
          Share
        </Link>
        <Link href="/pipeline/targeting" className="hover:text-[#282828]">
          Targeting
        </Link>
        <Link href="/pipeline/claude" className="hover:text-[#282828]">
          Claude
        </Link>
      </nav>

      <Funnel levels={levels} side={side} summary={summary} />

      <form action={logout} className="text-center">
        <button type="submit" className={`${small} text-black/50 underline underline-offset-[0.2em] hover:text-[#282828]`}>
          Sign out
        </button>
      </form>
    </div>
  );
}

function ReviewButton({ id, decision }: { id: string; decision: "keep" | "reject" }) {
  return (
    <form action={review}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="decision" value={decision} />
      <button
        type="submit"
        title={decision === "keep" ? "Keep it as a suspected target" : "Not a fit: mark it lost"}
        className={`border px-[calc(var(--grid)*0.25)] transition-colors ${
          decision === "keep"
            ? "border-[#282828] bg-[#282828] text-white hover:opacity-85"
            : "border-black/35 text-[#282828] hover:bg-black/5"
        }`}
      >
        {decision === "keep" ? "Keep" : "Reject"}
      </button>
    </form>
  );
}

function ReviveButton({ id }: { id: string }) {
  return (
    <form action={revive}>
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        title="Bring it back into the funnel where it was"
        className="border border-black/35 px-[calc(var(--grid)*0.25)] text-[#282828] transition-colors hover:bg-black/5"
      >
        Bring back
      </button>
    </form>
  );
}

function StepButton({ id, by, disabled, label }: { id: string; by: 1 | -1; disabled: boolean; label: string }) {
  return (
    <form action={step}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="by" value={by} />
      <button
        type="submit"
        disabled={disabled}
        aria-label={label}
        title={label}
        className="flex size-[var(--grid)] items-center justify-center border border-black/35 font-mono text-[#282828] transition-colors hover:bg-black/5 disabled:opacity-25 disabled:hover:bg-transparent"
      >
        {by > 0 ? "→" : "←"}
      </button>
    </form>
  );
}
