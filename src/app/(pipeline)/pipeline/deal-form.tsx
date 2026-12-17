"use client";

import { CURRENCY_SYMBOL } from "@/pipeline/config";
import { startTransition, useActionState, useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { CHANNELS } from "@/pipeline/channels";
import { STAGES, STATUSES } from "@/pipeline/stages";
import { createDeal, saveDeal, type FormState } from "./actions";
import { body, button, input, small } from "./ui";

/** A lead's fields, as the form edits them. */
export type DealValues = {
  id?: string;
  kind: "company" | "person";
  name: string;
  company: string;
  role: string;
  email: string;
  phone: string;
  link: string;
  address: string;
  source: string;
  stage: string;
  status: string;
  next_step: string;
  channel: string;
  next_due: string;
  value: string;
  tags: string;
  notes: string;
  fit: string;
  fit_reason: string;
};

function Field({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`flex flex-col gap-[calc(var(--grid)*0.2)] ${wide ? "sm:col-span-2" : ""}`}>
      <span className={`${small} text-black/65`}>{label}</span>
      {children}
    </label>
  );
}

/**
 * Adding a lead (no id) or changing one: a company (name, website, next
 * step, notes) or a person (contact details too, the best way to reach
 * them, and the stage). A
 * person's company is typed by name, picked from `companies` or new (the
 * store adds it). Changing the stage or status can carry a note, kept with
 * the move in its history.
 *
 * Sent from onSubmit rather than as the form's action, because React
 * clears a form after its action runs, which would throw away what was
 * typed whenever the save is refused.
 */
export default function DealForm({ deal, companies = [] }: { deal: DealValues; companies?: string[] }) {
  const editing = Boolean(deal.id);
  const person = deal.kind === "person";
  const [state, action, pending] = useActionState(editing ? saveDeal : createDeal, {} as FormState);

  // Once saved, the note has gone into the history, so clear it.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const changeNote = form.current?.elements.namedItem("change_note");
    if (state.saved && changeNote instanceof HTMLInputElement) changeNote.value = "";
  }, [state.saved]);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  }

  return (
    <form ref={form} onSubmit={submit} className="flex flex-col gap-[var(--grid)]">
      {deal.id && <input type="hidden" name="id" value={deal.id} />}
      {!editing && <input type="hidden" name="kind" value={deal.kind} />}
      <div className="grid grid-cols-1 gap-x-[var(--grid)] gap-y-[calc(var(--grid)*0.7)] sm:grid-cols-2">
        <Field label="Name *">
          <input name="name" defaultValue={deal.name} required maxLength={120} className={input} autoFocus={!editing} />
        </Field>
        {person ? (
          <>
            <Field label="Company">
              <input name="company" defaultValue={deal.company} maxLength={120} list="companies" className={input} />
              <datalist id="companies">
                {companies.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field label="Role">
              <input name="role" defaultValue={deal.role} maxLength={120} className={input} />
            </Field>
            <Field label="Email">
              <input name="email" type="email" defaultValue={deal.email} maxLength={200} className={input} />
            </Field>
            <Field label="Phone">
              <input name="phone" type="tel" defaultValue={deal.phone} maxLength={40} className={input} />
            </Field>
            <Field label="LinkedIn">
              <input name="link" defaultValue={deal.link} maxLength={500} className={input} placeholder="linkedin.com/in/…" />
            </Field>
            <Field label="Postal address (for letters)" wide>
              <input name="address" defaultValue={deal.address} maxLength={300} className={input} />
            </Field>
            <Field label="Stage">
              <select name="stage" defaultValue={deal.stage} className={input}>
                {STAGES.slice(1).map((s) => (
                  <option key={s.id} value={s.id} className="text-black">
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
          </>
        ) : (
          <>
            <Field label="Website">
              <input name="link" defaultValue={deal.link} maxLength={500} className={input} placeholder="example.com" />
            </Field>
            <Field label="Fit (1–5)">
              <select name="fit" defaultValue={deal.fit} className={input}>
                <option value="" className="text-black">
                  Not scored
                </option>
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={String(n)} className="text-black">
                    {n}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Why it fits" wide>
              <input name="fit_reason" defaultValue={deal.fit_reason} maxLength={1000} className={input} />
            </Field>
          </>
        )}
        <Field label="Status">
          <select name="status" defaultValue={deal.status} className={input}>
            {STATUSES.map((s) => (
              <option key={s} value={s} className="text-black">
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
        </Field>
        {person && (
          <Field label="Best way to reach them">
            <select name="channel" defaultValue={deal.channel} className={input}>
              <option value="" className="text-black">
                Not decided
              </option>
              {CHANNELS.map((c) => (
                <option key={c.id} value={c.id} className="text-black">
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Next step">
          <input
            name="next_step"
            defaultValue={deal.next_step}
            maxLength={200}
            className={input}
            placeholder={person ? "Follow up on the intro" : "Find who runs operations"}
          />
        </Field>
        <Field label="Next step due">
          <input name="next_due" type="date" defaultValue={deal.next_due} className={input} />
        </Field>
        {person && (
          <Field label={`Value (${CURRENCY_SYMBOL})`}>
            <input name="value" defaultValue={deal.value} inputMode="decimal" maxLength={20} className={input} />
          </Field>
        )}
        <Field label="Source">
          <input name="source" defaultValue={deal.source} maxLength={80} className={input} placeholder="LinkedIn, intro, event…" />
        </Field>
        <Field label="Tags (comma between)" wide>
          <input name="tags" defaultValue={deal.tags} maxLength={200} className={input} />
        </Field>
        <Field label="Notes" wide>
          <textarea
            name="notes"
            defaultValue={deal.notes}
            maxLength={5000}
            rows={5}
            className={`${input} h-auto min-h-[calc(var(--grid)*5)] py-[calc(var(--grid)*0.2)] [field-sizing:content]`}
          />
        </Field>
        {editing && (
          <Field label="Note for this change (kept in the history with a stage or status move)" wide>
            <input name="change_note" maxLength={2000} className={input} />
          </Field>
        )}
      </div>

      <div className="flex items-center gap-[var(--grid)]">
        <button type="submit" disabled={pending} className={button}>
          {pending ? "Saving…" : editing ? "Save" : person ? "Add person" : "Add company"}
        </button>
        <p role="status" className={`${body} text-[#282828]`}>
          {state.error ?? (state.saved ? "Saved." : "")}
        </p>
      </div>
    </form>
  );
}
