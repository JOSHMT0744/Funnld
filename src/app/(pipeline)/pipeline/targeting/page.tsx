import type { Metadata } from "next";
import { Suspense } from "react";
import { requireOwner } from "@/pipeline/auth";
import { readSettings } from "@/pipeline/settings";
import { readDeals, readEvents } from "@/pipeline/store";
import { researchThisWeek } from "@/pipeline/stats";
import Header from "../header";
import { figure, heading, small } from "../ui";
import TargetingForm from "./targeting-form";

export const metadata: Metadata = { title: "Targeting" };

export default function TargetingPage() {
  return (
    <>
      <Header />
      <Suspense fallback={<p className={`${small} text-black/55`}>Loading…</p>}>
        <Targeting />
      </Suspense>
    </>
  );
}

/*
 * Who the owner is looking for and how much: the ideal customer profile, the daily
 * outreach target and the companies a week from research, with the
 * research prompt made from them, ready to paste into Claude.
 */
async function Targeting() {
  await requireOwner();
  const [settings, deals, events] = await Promise.all([readSettings(), readDeals(), readEvents()]);
  const thisWeek = researchThisWeek(deals, events);
  const toReview = deals.filter((d) => d.review === "to_review" && d.status === "active").length;

  return (
    <div className="mx-auto flex max-w-[calc(var(--grid)*30)] flex-col gap-[var(--grid)]">
      <div>
        <h1 className={heading}>Targeting</h1>
        <p className={`${small} text-black/55`}>
          Research this week: <span className={figure}>{thisWeek}</span> / <span className={figure}>{settings.weeklyResearch}</span> companies ·{" "}
          <span className={figure}>{toReview}</span> waiting for review
        </p>
      </div>
      <TargetingForm settings={settings} />
    </div>
  );
}
