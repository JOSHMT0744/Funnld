"use client";

import Link from "next/link";
import { useState, useTransition, type ChangeEvent } from "react";
import type { ImportMode } from "@/pipeline/store";
import { checkImport, runImport, type ImportState } from "../actions";
import { body, button, figure, ghost, input, link, small } from "../ui";

/**
 * Pick a file, see what it would do, then import it: merged with the deals
 * here, or replacing them. Nothing is written until a button says so.
 */
export default function ImportForm() {
  const [text, setText] = useState("");
  const [state, setState] = useState<ImportState>({});
  const [pending, start] = useTransition();

  function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setState({});
    setText("");
    if (!file) return;
    file.text().then((t) => {
      setText(t);
      start(async () => setState(await checkImport(t)));
    });
  }

  function go(mode: ImportMode) {
    if (mode === "replace" && !confirm(`Replace every deal with this file? ${state.plan?.removed ?? 0} deal(s) not in it will be removed (a backup is kept).`)) {
      return;
    }
    start(async () => setState(await runImport(text, mode)));
  }

  const plan = state.plan;
  const ok = plan && plan.errors.length === 0;

  return (
    <div className="flex flex-col gap-[var(--grid)]">
      <input type="file" accept=".csv,text/csv" onChange={pick} className={`${input} h-auto py-[calc(var(--grid)*0.25)] file:mr-3 file:border-0 file:bg-[#282828] file:px-2 file:text-white`} />

      {pending && <p className={`${small} text-black/60`}>Working…</p>}
      {state.error && <p className={`${body} text-[#282828]`}>{state.error}</p>}

      {plan && !pending && (
        <div className={`${small} flex flex-col gap-[calc(var(--grid)*0.4)] border border-black/25 p-[calc(var(--grid)*0.6)]`}>
          {state.done ? (
            <p className={`${body} text-[#282828]`}>
              Imported.{" "}
              <Link href="/pipeline" className={link}>
                See the board
              </Link>
            </p>
          ) : (
            <p className="text-black/80">
              <span className={figure}>{plan.added}</span> new · <span className={figure}>{plan.updated}</span> updated ·{" "}
              <span className={figure}>{plan.unchanged}</span> unchanged
              {plan.removed > 0 && (
                <>
                  {" "}
                  · <span className={figure}>{plan.removed}</span> here but not in the file
                </>
              )}
            </p>
          )}
          {plan.ignored.length > 0 && <p className="text-black/55">Ignoring columns: {plan.ignored.join(", ")}</p>}
          {plan.errors.length > 0 && (
            <div className="text-[#282828]">
              <p>Fix these and pick the file again; nothing has been imported:</p>
              <ul className="list-disc pl-[var(--grid)]">
                {plan.errors.slice(0, 20).map((e) => (
                  <li key={e}>{e}</li>
                ))}
                {plan.errors.length > 20 && <li>…and {plan.errors.length - 20} more</li>}
              </ul>
            </div>
          )}
          {ok && !state.done && (
            <div className="mt-[calc(var(--grid)*0.4)] flex flex-wrap gap-[calc(var(--grid)*0.5)]">
              <button type="button" onClick={() => go("merge")} className={button}>
                Merge
              </button>
              <button type="button" onClick={() => go("replace")} className={ghost}>
                Replace all
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
