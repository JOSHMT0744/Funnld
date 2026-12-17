import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireOwner } from "@/pipeline/auth";
import { stageName } from "@/pipeline/stages";
import { describeEvent, lastActions } from "@/pipeline/stats";
import { peopleAt, readDeals, readEvents, type Deal as Lead, type PipelineEvent } from "@/pipeline/store";
import DealForm from "../../deal-form";
import { NextStep } from "../../deal-row";
import Header from "../../header";
import { ago, figure, heading, link, shortDate, small } from "../../ui";
import { DeleteButton, NoteForm } from "./deal-tools";

export const metadata: Metadata = { title: "Lead" };

export default function LeadPage({ params }: PageProps<"/pipeline/deals/[id]">) {
  return (
    <>
      <Header />
      <Suspense fallback={<p className={`${small} text-black/55`}>Loading…</p>}>
        <LeadView params={params} />
      </Suspense>
    </>
  );
}

const section = `${small} mb-[calc(var(--grid)*0.3)] uppercase tracking-[0.08em] text-black/45`;

/*
 * One lead. A person: who they are and where, how to reach them, what
 * happened last, then the notes (add one, and every note so far, newest
 * first). A company: its people, then its notes. Both: the full history
 * and the form to change the details, folded away until wanted.
 */
async function LeadView({ params }: { params: PageProps<"/pipeline/deals/[id]">["params"] }) {
  await requireOwner();
  const { id } = await params;
  const [deals, events] = await Promise.all([readDeals(), readEvents(id)]);
  const lead = deals.find((d) => d.id === id);
  if (!lead) notFound();
  const person = lead.kind === "person";
  const last = lastActions(events).get(id);
  const notes = events.filter((e) => e.note && e.type !== "deleted").reverse();
  const companies = deals.filter((d) => d.kind === "company").map((c) => c.name).sort((a, b) => a.localeCompare(b));

  return (
    <div className="mx-auto flex max-w-[calc(var(--grid)*30)] flex-col gap-[calc(var(--grid)*1.5)]">
      <header>
        <h1 className={`${heading} truncate`}>{lead.name}</h1>
        <p className={`${small} text-black/60`}>
          {person ? (
            <>
              {lead.role && `${lead.role} · `}
              {lead.company_id ? (
                <Link href={`/pipeline/deals/${lead.company_id}`} className={link}>
                  {lead.company}
                </Link>
              ) : (
                lead.company || "No company"
              )}{" "}
              · {stageName(lead.stage)}
            </>
          ) : (
            "Company · suspected target"
          )}
          {lead.status !== "active" && ` · ${lead.status}`}
          {last && (
            <>
              {" "}
              · last: {last.text} <span className="text-black/40">{ago(last.at)}</span>
            </>
          )}
        </p>
      </header>

      {person ? <Contact lead={lead} /> : <People lead={lead} people={peopleAt(deals, lead.id)} />}

      <section>
        <h2 className={section}>Notes</h2>
        <NoteForm id={lead.id} />
        {lead.notes && <p className={`${small} mt-[calc(var(--grid)*0.5)] whitespace-pre-wrap text-black/75`}>{lead.notes}</p>}
        <ol className="mt-[calc(var(--grid)*0.5)] flex flex-col">
          {notes.map((e, i) => (
            <li key={i} className={`${small} border-t border-black/10 py-[calc(var(--grid)*0.3)]`}>
              <span className={`${figure} mr-2 text-black/45`}>{shortDate(e.at)}</span>
              {e.type !== "note" && <span className="mr-2 text-black/45">{describeEvent({ ...e, note: "" })}</span>}
              <span className="whitespace-pre-wrap text-black/80">{e.note}</span>
            </li>
          ))}
        </ol>
      </section>

      <details className="group">
        <summary className={`${section} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
          <span className="group-open:hidden">▸</span>
          <span className="hidden group-open:inline">▾</span> Edit details
        </summary>
        <div className="mt-[calc(var(--grid)*0.5)]">
          <DealForm deal={lead} companies={companies} />
        </div>
      </details>

      <details className="group">
        <summary className={`${section} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
          <span className="group-open:hidden">▸</span>
          <span className="hidden group-open:inline">▾</span> History
        </summary>
        <ol className="mt-[calc(var(--grid)*0.3)] flex flex-col">
          {[...events].reverse().map((e, i) => (
            <li key={i} className={`${small} border-t border-black/10 py-[calc(var(--grid)*0.3)]`}>
              <span className={`${figure} mr-2 text-black/45`}>{shortDate(e.at)}</span>
              <span className="text-black/80">{history(e)}</span>
            </li>
          ))}
        </ol>
      </details>

      <div className={`${small} flex gap-[var(--grid)] text-black/50`}>
        <Link href={`/pipeline/shares?deal=${lead.id}`} className={link}>
          Share this {lead.kind}
        </Link>
        <DeleteButton id={lead.id} name={lead.name} />
      </div>
    </div>
  );
}

/** A person's contact details (each a link that starts the contact, but the address) and their next step. */
function Contact({ lead }: { lead: Lead }) {
  const items = [
    lead.email && { label: "Email", value: lead.email, href: `mailto:${lead.email}` },
    lead.phone && { label: "Phone", value: lead.phone, href: `tel:${lead.phone.replace(/[^\d+]/g, "")}` },
    lead.link && { label: "LinkedIn", value: lead.link.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""), href: lead.link },
    lead.address && { label: "Address", value: lead.address },
  ].filter(Boolean) as { label: string; value: string; href?: string }[];
  return (
    <section>
      <h2 className={section}>Contact</h2>
      {items.length ? (
        <dl className={`${small} grid grid-cols-[auto_minmax(0,1fr)] gap-x-[var(--grid)]`}>
          {items.map((i) => (
            <div key={i.label} className="contents">
              <dt className="text-black/45">{i.label}</dt>
              <dd className="truncate">
                {i.href ? (
                  <a href={i.href} className={link} {...(i.label === "LinkedIn" ? { target: "_blank", rel: "noopener noreferrer nofollow" } : {})}>
                    {i.value}
                  </a>
                ) : (
                  <span className="text-[#282828]">{i.value}</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className={`${small} text-black/45`}>No contact details yet: add them under Edit details.</p>
      )}
      <p className={`${small} mt-[calc(var(--grid)*0.3)] text-black/70 empty:hidden`}>
        <NextStep deal={lead} />
      </p>
    </section>
  );
}

/** A company's people, and a way to add one (which qualifies it). */
function People({ lead, people }: { lead: Lead; people: Lead[] }) {
  return (
    <section>
      <h2 className={section}>People</h2>
      {lead.link && (
        <p className={`${small} mb-[calc(var(--grid)*0.3)]`}>
          <a href={lead.link} target="_blank" rel="noopener noreferrer nofollow" className={link}>
            {lead.link.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
          </a>
        </p>
      )}
      <ul className={`${small} flex flex-col`}>
        {people.map((p) => (
          <li key={p.id}>
            <Link href={`/pipeline/deals/${p.id}`} className={link}>
              {p.name}
            </Link>
            <span className="text-black/50">
              {p.role && ` · ${p.role}`} · {stageName(p.stage)}
              {p.status !== "active" && ` · ${p.status}`}
            </span>
          </li>
        ))}
        {people.length === 0 && <li className="text-black/45">No one yet. Adding the person to talk to qualifies the company.</li>}
      </ul>
      <Link href={`/pipeline/new?kind=person&company=${lead.id}`} className={`${small} mt-[calc(var(--grid)*0.3)] inline-block ${link}`}>
        + Add a person
      </Link>
    </section>
  );
}

/** A history entry in full. */
function history(e: PipelineEvent): string {
  switch (e.type) {
    case "created":
      return `Added at ${stageName(e.to)}`;
    case "imported":
      return `Imported at ${stageName(e.to)}`;
    case "moved":
      return `${stageName(e.from)} → ${stageName(e.to)}${e.note ? `: ${e.note}` : ""}`;
    case "note":
      return `Note: ${e.note}`;
    default:
      return describeEvent(e);
  }
}
