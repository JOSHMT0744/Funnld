import { LOCALE, TIME_ZONE } from "@/pipeline/config";
import { stageIndex } from "@/pipeline/stages";
import type { PipelineEvent } from "@/pipeline/store";
import { figure, small } from "./ui";

const DAYS = 30;
const OUTREACH = stageIndex("outreach");

/** A date as YYYY-MM-DD where the owner is (TIME_ZONE), so days start at their midnight, not the server's. */
function day(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: TIME_ZONE });
}

/**
 * How many deals reached Outreach each day: added straight into it, or moved
 * on into it from an earlier stage. Each deal counts once a day. Imports are
 * left out, so loading a CSV doesn't show as a day's work.
 */
export function outreachByDay(events: PipelineEvent[]): Map<string, number> {
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  for (const e of events) {
    if (e.to !== "outreach") continue;
    const reached = e.type === "created" || (e.type === "moved" && e.note !== "import" && stageIndex(e.from) < OUTREACH);
    if (!reached) continue;
    const key = day(new Date(e.at));
    if (seen.has(`${key}|${e.deal_id}`)) continue;
    seen.add(`${key}|${e.deal_id}`);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

// A square's colour: grey for none, then the site's colour, stronger the
// closer the day came to the target, and full once it's met.
function shade(n: number, target: number): string {
  if (n <= 0) return "rgb(0 0 0 / 0.06)";
  const pct = Math.round(15 + 85 * Math.min(1, n / target));
  return `color-mix(in srgb, var(--theme) ${pct}%, white)`;
}

/*
 * Outreach a day over the last 30 days, in GitHub's contribution squares
 * but a single row, as wide as the top of the funnel: today on the right,
 * bluer the closer that day came to the daily target (Targeting page),
 * full once it was met. Hover a square for its count.
 */
export default function OutreachGrid({ events, target }: { events: PipelineEvent[]; target: number }) {
  const counts = outreachByDay(events);
  const today = day(new Date());
  // Noon UTC on today's local date, so stepping by days never slips over midnight.
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (DAYS - 1));
  const cells: { key: string; n: number }[] = [];
  for (; cells.length < DAYS; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = d.toISOString().slice(0, 10);
    cells.push({ key, n: counts.get(key) ?? 0 });
  }
  const total = (n: number) => cells.slice(-n).reduce((s, c) => s + c.n, 0);
  const label = (key: string) =>
    new Date(`${key}T12:00:00Z`).toLocaleDateString(LOCALE, { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });

  return (
    <section aria-label="Outreach a day" className="mx-auto w-full max-w-[calc(var(--grid)*30)]">
      <div className="flex gap-[2px] sm:gap-[3px]">
        {cells.map((c) => (
          <span
            key={c.key}
            title={`${c.n} of ${target} on ${label(c.key)}`}
            className={`aspect-square min-w-0 flex-1 rounded-[1px] sm:rounded-[3px] ${c.key === today ? "ring-1 ring-inset ring-black/45" : ""}`}
            style={{ background: shade(c.n, target) }}
          />
        ))}
      </div>
      <p className={`${small} mt-[calc(var(--grid)*0.15)] flex justify-between gap-[var(--grid)] whitespace-nowrap text-black/45`}>
        <span>Outreach · 30 days</span>
        <span>
          <span className={figure}>
            {total(1)} / {target}
          </span>{" "}
          today · <span className={figure}>{total(7)}</span> this week
          <span className="hidden sm:inline">
            {" "}
            · <span className={figure}>{total(DAYS)}</span> in all
          </span>
        </span>
      </p>
    </section>
  );
}
