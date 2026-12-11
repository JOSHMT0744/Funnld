import type { Metadata } from "next";
import { Suspense } from "react";
import { requireOwner } from "@/pipeline/auth";
import { STAGES } from "@/pipeline/stages";
import { DEAL_COLUMNS } from "@/pipeline/store";
import Header from "../header";
import { heading, link, small } from "../ui";
import ImportForm from "./import-form";

export const metadata: Metadata = { title: "Import" };

export default function ImportPage() {
  return (
    <>
      <Header />
      <h1 className={heading}>Import a CSV</h1>
      <Suspense fallback={<p className={`${small} text-black/55`}>Loading…</p>}>
        <Import />
      </Suspense>
    </>
  );
}

async function Import() {
  await requireOwner();
  return (
    <div className="flex max-w-[calc(var(--grid)*30)] flex-col gap-[var(--grid)]">
      <div className={`${small} flex flex-col gap-[calc(var(--grid)*0.4)] text-black/65`}>
        <p>
          The first row names the columns. Only <span className="text-[#282828]">name</span> is needed; the others are{" "}
          {DEAL_COLUMNS.filter((c) => c !== "name").join(", ")}. Columns with other names are ignored.
        </p>
        <p>
          Stage can be a stage’s name or id ({STAGES.map((s) => s.id).join(", ")}); without one a deal starts at
          Suspected target. Status is active, parked or lost.
        </p>
        <p>
          A row whose id is a deal already here updates it; the rest are added. Easiest round trip:{" "}
          <a href="/pipeline/export?file=deals" className={link}>
            export
          </a>
          , edit in Excel, import with merge. Both files are backed up before any import.
        </p>
      </div>
      <ImportForm />
    </div>
  );
}
