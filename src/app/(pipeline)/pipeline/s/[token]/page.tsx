import { ownerName } from "@/pipeline/config";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { after, connection } from "next/server";
import { Suspense } from "react";
import { findShare, recordView, type Share } from "@/pipeline/shares";
import { STAGES, stageIndex, stageName } from "@/pipeline/stages";
import { lastActions, waiting } from "@/pipeline/stats";
import { readDeals, readEvents, type Deal, type PipelineEvent } from "@/pipeline/store";
import DealRow, { CompanyGroup } from "../../deal-row";
import FolderTree from "../../folder-tree";
import Funnel, { type Level } from "../../funnel";
import Header from "../../header";
import { body, figure, heading, link, money, shortDate, small } from "../../ui";

// The link carries its own key, so it isn't passed on to sites it links to.
export const metadata: Metadata = { title: "Shared", referrer: "no-referrer" };

/*
 * A shared view of the pipeline (shares.ts), for someone without a login:
 * read-only, live (it reads the data as it is now), and only what the
 * link allows. A link that's wrong, revoked or run out is a plain 404, so
 * nothing says it ever existed.
 */
export default function SharedPage({ params }: PageProps<"/pipeline/s/[token]">) {
  return (
    <Suspense fallback={<p className={`${small} text-black/55`}>Loading…</p>}>
      <Shared params={params} />
    </Suspense>
  );
}

async function Shared({ params }: { params: PageProps<"/pipeline/s/[token]">["params"] }) {
  await connection();
  const { token } = await params;
  const share = await findShare(token);
  if (!share) notFound();
  after(() => recordView(share.id));

  const base = `/pipeline/s/${token}`;
  const [deals, events] = await Promise.all([readDeals(), readEvents()]);

  return (
    <>
      <Header href={base} />
      {share.scope === "deal" ? (
        <SharedDeal share={share} deal={deals.find((d) => d.id === share.dealId)} events={events} />
      ) : (
        <SharedFunnel share={share} deals={deals} events={events} />
      )}
      <p className={`${small} mt-[calc(var(--grid)*3)] text-black/45`}>
        {ownerName() ? `Shared by ${ownerName()} · ` : "Shared · "}live, read-only ·{" "}
        {share.expiresAt ? `this link works until ${shortDate(share.expiresAt)}` : "this link works until it’s revoked"}
      </p>
    </>
  );
}

function SharedFunnel({ share, deals, events }: { share: Share; deals: Deal[]; events: PipelineEvent[] }) {
  const last = lastActions(events);
  const active = deals.filter((d) => d.kind === "person" && d.status === "active");
  const targets = waiting(deals);
  const value = active.reduce((sum, d) => sum + (Number(d.value) || 0), 0);
  // Contact details never go out on a share link; the profile link only if allowed.
  const row = (d: Deal) => (
    <DealRow
      key={d.id}
      deal={d}
      last={last.get(d.id)}
      href={share.showLinks && d.link ? d.link : undefined}
      showValue={share.showValues}
      showNotes={share.showNotes}
    />
  );
  const levels: Level[] = STAGES.map((s, i) => {
    const here =
      i === 0
        ? targets
        : active.filter((d) => d.stage === s.id).sort((a, b) => (a.next_due || "9999").localeCompare(b.next_due || "9999"));
    const groups = new Map<string, Deal[]>();
    if (i > 0) for (const d of here) groups.set(d.company || "No company", [...(groups.get(d.company || "No company") ?? []), d]);
    return {
      id: s.id,
      name: s.name,
      count: here.length,
      folder: (
        <FolderTree
          items={
            i === 0
              ? here.map(row)
              : [...groups.entries()].map(([name, people]) => (
                  <CompanyGroup key={name} name={name} people={people.length} tree={<FolderTree items={people.map(row)} />} />
                ))
          }
        />
      ),
    };
  });

  return (
    <div className="flex flex-col gap-[calc(var(--grid)*1.5)]">
      <h1 className={`${heading} text-center`}>{share.label}</h1>
      <Funnel
        levels={levels}
        summary={
          <p className={`${small} text-center text-black/55`}>
            <span className={figure}>{targets.length}</span> companies to qualify · <span className={figure}>{active.length}</span>{" "}
            people active
            {share.showValues && value > 0 && (
              <>
                {" "}
                · <span className={figure}>{money(value)}</span> in play
              </>
            )}{" "}
            · <span className={figure}>{deals.filter((d) => d.status === "parked").length}</span> parked ·{" "}
            <span className={figure}>{deals.filter((d) => d.status === "lost").length}</span> disqualified
          </p>
        }
      />
    </div>
  );
}

function SharedDeal({ share, deal, events }: { share: Share; deal?: Deal; events: PipelineEvent[] }) {
  if (!deal) return <p className={`${body} text-black/60`}>This deal is no longer in the pipeline.</p>;

  // Moves and status changes always; notes only if the link allows them.
  const history = events
    .filter((e) => e.deal_id === deal.id)
    .filter((e) => ["created", "imported", "moved", "status"].includes(e.type) || (share.showNotes && e.type === "note"))
    .reverse();

  return (
    <div className="flex max-w-[calc(var(--grid)*28)] flex-col gap-[var(--grid)]">
      <div>
        <h1 className={`${heading} truncate`}>{deal.name}</h1>
        <p className={`${small} text-black/60`}>
          {[deal.company, deal.role].filter(Boolean).join(" · ")}
          {share.showLinks && deal.link && (
            <>
              {" "}
              ·{" "}
              <a href={deal.link} target="_blank" rel="noopener noreferrer nofollow" className={link}>
                link
              </a>
            </>
          )}
        </p>
      </div>

      <ol className="flex flex-wrap gap-1" aria-label="Stages">
        {STAGES.map((s, i) => {
          const at = s.id === deal.stage;
          const passed = i < stageIndex(deal.stage);
          return (
            <li
              key={s.id}
              title={s.name}
              aria-current={at ? "step" : undefined}
              className={`${small} border px-[calc(var(--grid)*0.3)] ${
                at
                  ? "border-[var(--theme)] bg-[var(--theme)] text-white"
                  : passed
                    ? "border-black/30 bg-[#f0ede6] text-black/70"
                    : "border-black/15 text-black/35"
              }`}
            >
              {s.name}
            </li>
          );
        })}
      </ol>

      <dl className={`${small} grid grid-cols-[auto_1fr] gap-x-[var(--grid)] text-black/80`}>
        <dt className="text-black/50">Status</dt>
        <dd>{deal.status.charAt(0).toUpperCase() + deal.status.slice(1)}</dd>
        <dt className="text-black/50">Next step</dt>
        <dd>
          {deal.next_step || "None yet"}
          {deal.next_due && <span className={`${figure} ml-2 text-black/50`}>{shortDate(deal.next_due)}</span>}
        </dd>
        {share.showValues && deal.value && (
          <>
            <dt className="text-black/50">Value</dt>
            <dd className={figure}>{money(Number(deal.value))}</dd>
          </>
        )}
      </dl>

      {share.showNotes && deal.notes && <p className={`${small} whitespace-pre-wrap text-black/70`}>{deal.notes}</p>}

      <section className="flex flex-col gap-[calc(var(--grid)*0.5)]">
        <h2 className={`${small} text-black/60`}>History</h2>
        <ol className="border-t border-black/15">
          {history.map((e, i) => (
            <li key={i} className={`${small} border-b border-black/15 py-[calc(var(--grid)*0.4)]`}>
              <span className={`${figure} mr-2 text-black/45`}>{shortDate(e.at)}</span>
              {e.type === "moved"
                ? `${stageName(e.from)} → ${stageName(e.to)}`
                : e.type === "status"
                  ? e.to === "active"
                    ? "Back to active"
                    : `Marked ${e.to}`
                  : e.type === "note"
                    ? "Note"
                    : `Added at ${stageName(e.to)}`}
              {share.showNotes && e.note && <p className="whitespace-pre-wrap text-black/65">{e.note}</p>}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
