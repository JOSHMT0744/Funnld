import { formatMoney, LOCALE } from "@/pipeline/config";
/*
 * The pipeline's shared styles. It's a working tool rather than a page to
 * read, so it keeps the site's colour, grid and type, but sizes things for
 * use: rows a grid cell tall, controls a cell and a half.
 */

/** Ordinary text: capitals half a cell tall. */
export const body = "font-sans text-[length:calc(var(--grid)*0.5/var(--cap))] leading-[var(--grid)]";

/** Small print: labels, dates, counts. */
export const small = "font-sans text-[length:calc(var(--grid)*0.4/var(--cap))] leading-[var(--grid)]";

/** Figures, in the mono face. */
export const figure = "font-mono tabular-nums";

/** A page heading. */
export const heading =
  "font-sans text-[length:calc(var(--grid)*0.85/var(--cap))] leading-[calc(var(--grid)*2)] text-[#282828]";

/** A text box, darker-edged when in use. */
export const input =
  `${body} block h-[calc(var(--grid)*1.5)] w-full rounded-none border border-black/20 bg-white px-[calc(var(--grid)*0.3)] text-[#282828] caret-black outline-none ` +
  "placeholder:text-black/35 focus:border-black/70";

/** A dark button with white text. */
export const button =
  `${body} inline-flex h-[calc(var(--grid)*1.5)] items-center justify-center gap-2 rounded-none bg-[#282828] px-[calc(var(--grid)*0.6)] text-white ` +
  "transition-opacity hover:opacity-85 disabled:opacity-50";

/** A quiet button: outlined. */
export const ghost =
  `${body} inline-flex h-[calc(var(--grid)*1.5)] items-center justify-center gap-2 rounded-none border border-black/35 px-[calc(var(--grid)*0.6)] text-[#282828] ` +
  "transition-colors hover:bg-black/5 disabled:opacity-40";

/** A link: underlined, fading on hover. */
export const link = "text-[#282828] underline decoration-black/30 underline-offset-[0.2em] transition-opacity hover:opacity-70";

/** A short date: "9 Dec", or "9 Dec 2025" if not this year. */
export function shortDate(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const sameYear = d.getUTCFullYear() === new Date().getUTCFullYear();
  return d.toLocaleDateString(LOCALE, { day: "numeric", month: "short", year: sameYear ? undefined : "numeric", timeZone: "UTC" });
}

/** Whole days since a time. */
export function daysSince(iso: string, now = Date.now()): number {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : Math.max(0, Math.floor((now - t) / 86_400_000));
}

/** "£1,200" from 1200, in the pipeline's currency (src/pipeline/config.ts). */
export const money = formatMoney;

/** "today", "yesterday", "3d ago". */
export function ago(iso: string, now = Date.now()): string {
  const days = daysSince(iso, now);
  return days === 0 ? "today" : days === 1 ? "yesterday" : `${days}d ago`;
}
