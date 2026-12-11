"use client";

import { CURRENCY_SYMBOL } from "@/pipeline/config";
import { useActionState, useState } from "react";
import { DURATIONS } from "@/pipeline/share-durations";
import { makeShare, type ShareState } from "../actions";
import { body, button, ghost, input, small } from "../ui";

const check = "size-[calc(var(--grid)*0.6)] accent-[#282828]";

/**
 * Makes a share link: the whole funnel or one deal, how long it lasts,
 * and what it shows besides names, companies, stages and next steps. The
 * new link is shown once, here, to copy.
 */
export default function ShareForm({ deals, dealId }: { deals: { id: string; name: string }[]; dealId?: string }) {
  const [state, action, pending] = useActionState(makeShare, {} as ShareState);
  const [scope, setScope] = useState<"funnel" | "deal">(dealId ? "deal" : "funnel");
  const [copied, setCopied] = useState(false);
  const url = state.token ? `${window.location.origin}/pipeline/s/${state.token}` : "";

  return (
    <div className="flex flex-col gap-[var(--grid)]">
      {url && (
        <div className="flex flex-col gap-[calc(var(--grid)*0.4)] border border-[var(--theme)] p-[calc(var(--grid)*0.6)]">
          <p className={`${small} text-[#282828]`}>
            Link for <strong className="font-medium">{state.label}</strong>. Copy it now: it isn’t shown again.
          </p>
          <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className={`${input} font-mono text-[length:calc(var(--grid)*0.38/var(--cap))]`} />
          <div>
            <button
              type="button"
              className={ghost}
              onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true))}
            >
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
        </div>
      )}

      <form
        action={(form) => {
          setCopied(false);
          return action(form);
        }}
        className="flex flex-col gap-[calc(var(--grid)*0.7)]"
      >
        <fieldset className="flex flex-col gap-[calc(var(--grid)*0.2)]">
          <legend className={`${small} text-black/65`}>Share</legend>
          <label className={`${body} flex items-center gap-2`}>
            <input type="radio" name="scope" value="funnel" checked={scope === "funnel"} onChange={() => setScope("funnel")} className={check} />
            The whole funnel
          </label>
          <label className={`${body} flex items-center gap-2`}>
            <input type="radio" name="scope" value="deal" checked={scope === "deal"} onChange={() => setScope("deal")} disabled={deals.length === 0} className={check} />
            One deal
          </label>
        </fieldset>

        {scope === "deal" && (
          <label className="flex flex-col gap-[calc(var(--grid)*0.2)]">
            <span className={`${small} text-black/65`}>Deal</span>
            <select name="deal" defaultValue={dealId} className={input}>
              {deals.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="flex flex-col gap-[calc(var(--grid)*0.2)]">
          <span className={`${small} text-black/65`}>Name (for you, and shown at the top)</span>
          <input name="label" maxLength={80} placeholder="For my cofounder" className={input} />
        </label>

        <label className="flex flex-col gap-[calc(var(--grid)*0.2)]">
          <span className={`${small} text-black/65`}>Works for</span>
          <select name="duration" defaultValue="never" className={input}>
            {Object.entries(DURATIONS).map(([key, d]) => (
              <option key={key} value={key}>
                {d.label}
              </option>
            ))}
          </select>
        </label>

        <fieldset className="flex flex-col gap-[calc(var(--grid)*0.2)]">
          <legend className={`${small} text-black/65`}>Also show (names, stages and next steps always show)</legend>
          <label className={`${body} flex items-center gap-2`}>
            <input type="checkbox" name="notes" className={check} /> Notes
          </label>
          <label className={`${body} flex items-center gap-2`}>
            <input type="checkbox" name="values" className={check} /> Values ({CURRENCY_SYMBOL})
          </label>
          <label className={`${body} flex items-center gap-2`}>
            <input type="checkbox" name="links" className={check} /> Contact links
          </label>
        </fieldset>

        <div className="flex items-center gap-[var(--grid)]">
          <button type="submit" disabled={pending} className={button}>
            {pending ? "Making…" : "Make link"}
          </button>
          {state.error && <p className={`${small} text-[#282828]`}>{state.error}</p>}
        </div>
      </form>
    </div>
  );
}
