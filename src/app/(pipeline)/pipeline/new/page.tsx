import type { Metadata } from "next";
import { Suspense } from "react";
import { requireOwner } from "@/pipeline/auth";
import { findStage } from "@/pipeline/stages";
import { FIRST_PERSON_STAGE, readDeals } from "@/pipeline/store";
import DealForm from "../deal-form";
import Header from "../header";
import { heading, small } from "../ui";

export const metadata: Metadata = { title: "New lead" };

export default function NewLeadPage({ searchParams }: PageProps<"/pipeline/new">) {
  return (
    <>
      <Header />
      <Suspense fallback={<p className={`${small} text-black/55`}>Loading…</p>}>
        <NewLead searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/*
 * ?kind=company adds a suspected target; otherwise a person, at the stage
 * in ?stage= (Qualified lead if none) and at the company whose id is in
 * ?company= (from a company's "+ Person": qualifying it).
 */
async function NewLead({ searchParams }: { searchParams: PageProps<"/pipeline/new">["searchParams"] }) {
  await requireOwner();
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const kind = one(params.kind) === "company" ? "company" : "person";
  const deals = await readDeals();
  const companies = deals.filter((d) => d.kind === "company");
  const at = companies.find((c) => c.id === one(params.company));
  const stage = findStage(one(params.stage));

  return (
    <>
      <h1 className={`${heading} mb-[var(--grid)]`}>
        {kind === "company" ? "New company" : at ? `New person at ${at.name}` : "New person"}
      </h1>
      <DealForm
        companies={companies.map((c) => c.name).sort((a, b) => a.localeCompare(b))}
        deal={{
          kind,
          name: "",
          company: at?.name ?? "",
          role: "",
          email: "",
          phone: "",
          link: "",
          address: "",
          source: "",
          stage: kind === "company" ? "suspected" : stage && stage !== "suspected" ? stage : FIRST_PERSON_STAGE,
          status: "active",
          next_step: "",
          channel: "",
          next_due: "",
          value: "",
          tags: "",
          notes: "",
          fit: "",
          fit_reason: "",
        }}
      />
    </>
  );
}
