"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { CHUTE_REASONS } from "@/pipeline/stages";
import { disqualifyLead, type FormState } from "./actions";
import { input, small } from "./ui";

/**
 * The chute on a row: ✕ opens a small form asking why, and drops the lead
 * out of the funnel at its stage. For a person it can drop their company
 * too, when the company is the reason. Escape or Cancel closes it.
 */
export default function Chute({ id, stage, name, company }: { id: string; stage: string; name: string; company?: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(disqualifyLead, {} as FormState);
  const list = useId();
  const box = useRef<HTMLDivElement>(null);

  // Close on a click outside.
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Disqualify ${name}`}
        title="Disqualify: drop out at this stage"
        className={`flex size-[var(--grid)] items-center justify-center border font-mono transition-colors ${
          open ? "border-[#282828] bg-[#282828] text-white" : "border-black/35 text-black/60 hover:bg-black/5 hover:text-[#282828]"
        }`}
      >
        ✕
      </button>
      {open && (
        <form
          action={action}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.stopPropagation(); // keep the level open; just close this
            setOpen(false);
          }}
          className={`${small} absolute right-0 top-[calc(100%+var(--grid)*0.15)] z-20 flex w-[calc(var(--grid)*10)] flex-col gap-[calc(var(--grid)*0.3)] border border-black/40 bg-[#faf8f4] p-[calc(var(--grid)*0.4)] shadow-[0_4px_16px_rgb(0_0_0/0.08)]`}
        >
          <input type="hidden" name="id" value={id} />
          <label className="flex flex-col gap-[calc(var(--grid)*0.15)]">
            <span className="text-[#282828]">Disqualify {name}: why?</span>
            <input
              name="reason"
              list={list}
              required
              maxLength={300}
              autoFocus
              placeholder="Pick or type a reason"
              className={input}
            />
            <datalist id={list}>
              {(CHUTE_REASONS[stage] ?? []).map((r) => (
                <option key={r} value={r} />
              ))}
            </datalist>
          </label>
          {company && (
            <label className="flex items-center gap-[calc(var(--grid)*0.25)] text-black/65">
              <input type="checkbox" name="company" className="accent-[#282828]" />
              Drop {company} too
            </label>
          )}
          {state.error && <p className="text-[var(--theme)]">{state.error}</p>}
          <div className="flex justify-end gap-[calc(var(--grid)*0.3)]">
            <button type="button" onClick={() => setOpen(false)} className="px-[calc(var(--grid)*0.25)] text-black/55 hover:text-[#282828]">
              Cancel
            </button>
            <button
              type="submit"
              disabled={pending}
              className="border border-[#282828] bg-[#282828] px-[calc(var(--grid)*0.25)] text-white hover:opacity-85 disabled:opacity-50"
            >
              {pending ? "…" : "Disqualify"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
