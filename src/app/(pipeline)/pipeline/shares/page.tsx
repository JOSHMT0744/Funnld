import type { Metadata } from "next";
import { Suspense } from "react";
import { requireOwner } from "@/pipeline/auth";
import { isLive, listShares, type Share } from "@/pipeline/shares";
import { readDeals } from "@/pipeline/store";
import { endShare } from "../actions";
import Header from "../header";
import { figure, heading, shortDate, small } from "../ui";
import ShareForm from "./share-form";

export const metadata: Metadata = { title: "Share" };

/*
 * Making and revoking share links (shares.ts). ?deal=<id> starts the form
 * on that deal (the "Share" link on a deal's page).
 */
export default function SharesPage({ searchParams }: PageProps<"/pipeline/shares">) {
  return (
    <>
      <Header />
      <h1 className={`${heading} mb-[var(--grid)]`}>Share</h1>
      <Suspense fallback={<p className={`${small} text-black/55`}>Loading…</p>}>
        <Shares searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Shares({ searchParams }: { searchParams: PageProps<"/pipeline/shares">["searchParams"] }) {
  await requireOwner();
  const raw = (await searchParams).deal;
  const [shares, deals] = await Promise.all([listShares(), readDeals()]);
  const names = new Map(deals.map((d) => [d.id, d.name]));
  const live = shares.filter((s) => isLive(s));
  const ended = shares.filter((s) => !isLive(s));

  return (
    <div className="grid grid-cols-1 gap-[calc(var(--grid)*2)] lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section>
        <ShareForm
          deals={deals.map((d) => ({ id: d.id, name: d.company ? `${d.name} (${d.company})` : d.name }))}
          dealId={typeof raw === "string" && names.has(raw) ? raw : undefined}
        />
      </section>

      <section className="flex flex-col gap-[var(--grid)]">
        <h2 className={`${small} text-black/60`}>Working links</h2>
        {live.length === 0 ? (
          <p className={`${small} text-black/50`}>None yet.</p>
        ) : (
          <ul className="border-t border-black/15">
            {live.map((s) => (
              <ShareRow key={s.id} share={s} dealName={names.get(s.dealId)} />
            ))}
          </ul>
        )}
        {ended.length > 0 && (
          <>
            <h2 className={`${small} mt-[var(--grid)] text-black/60`}>Ended</h2>
            <ul className="border-t border-black/15 opacity-60">
              {ended.map((s) => (
                <ShareRow key={s.id} share={s} dealName={names.get(s.dealId)} />
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

function ShareRow({ share: s, dealName }: { share: Share; dealName?: string }) {
  const live = isLive(s);
  const shows = [s.showNotes && "notes", s.showValues && "values", s.showLinks && "links"].filter(Boolean);
  return (
    <li className={`${small} flex items-start gap-[var(--grid)] border-b border-black/15 py-[calc(var(--grid)*0.5)]`}>
      <div className="min-w-0 grow">
        <p className="truncate text-[#282828]">
          {s.label}
          <span className="text-black/50"> · {s.scope === "deal" ? (dealName ?? "a deleted deal") : "whole funnel"}</span>
        </p>
        <p className="text-black/55">
          {shows.length ? `Shows ${shows.join(", ")}` : "No notes, values or links"} ·{" "}
          {s.revokedAt
            ? `revoked ${shortDate(s.revokedAt)}`
            : s.expiresAt
              ? `${live ? "until" : "ended"} ${shortDate(s.expiresAt)}`
              : "until revoked"}
        </p>
        <p className={`${figure} text-black/45`}>
          {s.views ? `${s.views} view${s.views === 1 ? "" : "s"}, last ${shortDate(s.lastViewedAt)}` : "not opened yet"}
        </p>
      </div>
      {live && (
        <form action={endShare}>
          <input type="hidden" name="id" value={s.id} />
          <button type="submit" className="text-black/55 underline underline-offset-[0.2em] hover:text-[#282828]">
            Revoke
          </button>
        </form>
      )}
    </li>
  );
}
