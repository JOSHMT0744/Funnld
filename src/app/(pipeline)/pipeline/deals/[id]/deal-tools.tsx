"use client";

import { useActionState, useEffect, useRef } from "react";
import { note, remove, type FormState } from "../../actions";
import { ghost, input, small } from "../../ui";

/** Adds a note to the lead’s history. */
export function NoteForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(note, {} as FormState);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.saved) form.current?.reset();
  }, [state.saved]);

  return (
    <form ref={form} action={action} className="flex flex-col gap-[calc(var(--grid)*0.4)]">
      <input type="hidden" name="id" value={id} />
      <textarea
        name="note"
        required
        maxLength={2000}
        rows={2}
        placeholder="What happened?"
        className={`${input} h-auto min-h-[calc(var(--grid)*2.5)] py-[calc(var(--grid)*0.2)] [field-sizing:content]`}
      />
      <div className="flex items-center gap-[var(--grid)]">
        <button type="submit" disabled={pending} className={ghost}>
          {pending ? "Adding…" : "Add note"}
        </button>
        {state.error && <p className={`${small} text-[#282828]`}>{state.error}</p>}
      </div>
    </form>
  );
}

/** Deletes the lead, after asking. Its history stays in events.csv. */
export function DeleteButton({ id, name }: { id: string; name: string }) {
  return (
    <form
      action={remove}
      onSubmit={(e) => {
        if (!confirm(`Delete ${name}? To keep it but take it out of the funnel, mark it lost or parked instead.`)) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button type="submit" className={`${small} text-black/50 underline underline-offset-[0.2em] hover:text-[#282828]`}>
        Delete
      </button>
    </form>
  );
}
