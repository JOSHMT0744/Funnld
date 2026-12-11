import { connection } from "next/server";
import { isOwner } from "@/pipeline/auth";
import { forSpreadsheet } from "@/pipeline/csv";
import { exportFile } from "@/pipeline/store";

/*
 * /pipeline/export?file=deals (or events): the CSV as a download, with a
 * byte order mark so Excel reads it as UTF-8, and any cell that would run
 * as a formula marked as text (csv.ts). Owner only.
 */
export async function GET(request: Request) {
  await connection();
  if (!(await isOwner())) return new Response("Not found", { status: 404 });

  const which = new URL(request.url).searchParams.get("file") === "events" ? "events" : "deals";
  const date = new Date().toISOString().slice(0, 10);
  return new Response("﻿" + forSpreadsheet(await exportFile(which)), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="pipeline-${which}-${date}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
