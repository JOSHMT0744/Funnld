"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import { ICP_FIELDS, researchPrompt, type Settings } from "@/pipeline/targeting";
import { saveTargeting, type TargetingState } from "../actions";
import { body, button, ghost, input, small } from "../ui";

const section = `${small} uppercase tracking-[0.08em] text-black/45`;

/**
 * The profile and targets, and the research prompt they make, which
 * follows what's typed so the prompt can be copied before saving.
 */
export default function TargetingForm({ settings }: { settings: Settings }) {
  const [state, action, pending] = useActionState(saveTargeting, {} as TargetingState);
  const [draft, setDraft] = useState(settings);
  const [copied, setCopied] = useState(false);
  const prompt = researchPrompt(draft);

  const setIcp = (key: string, value: string) => setDraft((d) => ({ ...d, icp: { ...d.icp, [key]: value } }));
  const setNumber = (key: "dailyTarget" | "weeklyResearch", value: string) =>
    setDraft((d) => ({ ...d, [key]: Number(value) || d[key] }));

  // Sent from onSubmit, not as the form's action, so a refused save keeps what was typed.
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  }

  async function copy() {
    await navigator.clipboard.writeText(prompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-[calc(var(--grid)*1.5)]">
      <section className="grid grid-cols-1 gap-[calc(var(--grid)*0.7)] sm:grid-cols-2">
        <label className="flex flex-col gap-[calc(var(--grid)*0.2)]">
          <span className={`${small} text-black/65`}>Messages a day</span>
          <input
            name="dailyTarget"
            type="number"
            min={1}
            max={1000}
            required
            defaultValue={settings.dailyTarget}
            onChange={(e) => setNumber("dailyTarget", e.target.value)}
            className={input}
          />
        </label>
        <label className="flex flex-col gap-[calc(var(--grid)*0.2)]">
          <span className={`${small} text-black/65`}>New companies a week (research)</span>
          <input
            name="weeklyResearch"
            type="number"
            min={1}
            max={1000}
            required
            defaultValue={settings.weeklyResearch}
            onChange={(e) => setNumber("weeklyResearch", e.target.value)}
            className={input}
          />
        </label>
      </section>

      <section className="flex flex-col gap-[calc(var(--grid)*0.7)]">
        <h2 className={section}>Ideal customer profile</h2>
        {ICP_FIELDS.map((f) => (
          <label key={f.key} className="flex flex-col gap-[calc(var(--grid)*0.2)]">
            <span className={`${small} text-black/65`}>{f.label}</span>
            <textarea
              name={f.key}
              defaultValue={settings.icp[f.key]}
              onChange={(e) => setIcp(f.key, e.target.value)}
              placeholder={f.hint}
              maxLength={3000}
              rows={f.rows}
              className={`${input} h-auto py-[calc(var(--grid)*0.2)] [field-sizing:content]`}
            />
          </label>
        ))}
      </section>

      <div className="flex items-center gap-[var(--grid)]">
        <button type="submit" disabled={pending} className={button}>
          {pending ? "Saving…" : "Save"}
        </button>
        <p role="status" className={`${body} text-[#282828]`}>
          {state.error ?? (state.saved ? "Saved." : "")}
        </p>
      </div>

      <section className="flex flex-col gap-[calc(var(--grid)*0.4)]">
        <div className="flex items-center justify-between">
          <h2 className={section}>Research prompt</h2>
          <button type="button" onClick={copy} className={ghost}>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <p className={`${small} text-black/55`}>
          Paste into Claude with the Pipeline connector and Research on. It asks for 25 at a time (run it four times for 100); the
          connector also offers it as the “research_companies” prompt.
        </p>
        <pre className="max-h-[calc(var(--grid)*16)] overflow-auto whitespace-pre-wrap bg-black/[0.04] p-[calc(var(--grid)*0.4)] font-mono text-[length:calc(var(--grid)*0.36/var(--cap))] text-black/80">
          {prompt}
        </pre>
      </section>
    </form>
  );
}
