/*
 * The few things that differ from one owner to the next, set by
 * environment variables, with defaults. NEXT_PUBLIC_ ones are read by
 * pages in the browser too, so they're fixed when the app is built;
 * PIPELINE_OWNER_NAME is read on the server when needed.
 *
 *   PIPELINE_OWNER_NAME              shown on share links and to Claude
 *                                    ("Shared by Sam", "Sam's pipeline");
 *                                    left out when unset
 *   NEXT_PUBLIC_PIPELINE_CURRENCY    ISO 4217 code for deal values, default GBP
 *   NEXT_PUBLIC_PIPELINE_TIME_ZONE   where a day starts, for the outreach
 *                                    strip, default Europe/London
 *   NEXT_PUBLIC_PIPELINE_LOCALE      number and date formats, default en-GB
 */

export const CURRENCY = process.env.NEXT_PUBLIC_PIPELINE_CURRENCY || "GBP";
export const TIME_ZONE = process.env.NEXT_PUBLIC_PIPELINE_TIME_ZONE || "Europe/London";
export const LOCALE = process.env.NEXT_PUBLIC_PIPELINE_LOCALE || "en-GB";

/** The owner's name, or "" when not set. */
export function ownerName(): string {
  return (process.env.PIPELINE_OWNER_NAME ?? "").trim();
}

/** "Sam's pipeline", or "Pipeline" when no name is set. */
export function pipelineTitle(): string {
  const name = ownerName();
  return name ? `${name}'s pipeline` : "Pipeline";
}

const money = new Intl.NumberFormat(LOCALE, { style: "currency", currency: CURRENCY, maximumFractionDigits: 0 });

/** A value in the pipeline's currency, whole units: "£1,200". */
export function formatMoney(value: number): string {
  return money.format(value);
}

/** The currency's symbol, for labels: "£". */
export const CURRENCY_SYMBOL = money.formatToParts(0).find((p) => p.type === "currency")?.value ?? CURRENCY;
