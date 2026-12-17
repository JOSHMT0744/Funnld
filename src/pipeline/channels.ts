import type { Deal } from "./store";

/*
 * How to reach a person for their next step: by email, LinkedIn, phone or
 * letter, each needing one contact detail. While that detail is missing,
 * finding it comes first, so the board and the tools show it as part of
 * the next step. Companies have no channel: their next step is finding
 * the person to talk to.
 */

export const CHANNELS = [
  { id: "email", name: "Email", field: "email", detail: "email address" },
  { id: "linkedin", name: "LinkedIn", field: "link", detail: "LinkedIn profile" },
  { id: "phone", name: "Phone", field: "phone", detail: "phone number" },
  { id: "letter", name: "Letter", field: "address", detail: "postal address" },
] as const;

export type ChannelId = (typeof CHANNELS)[number]["id"];

const ALIASES: Record<string, ChannelId> = { "e-mail": "email", "linked in": "linkedin", call: "phone", post: "letter" };

/** A channel by id or name, any case, or undefined. */
export function findChannel(value: string): ChannelId | undefined {
  const v = value.trim().toLowerCase();
  return CHANNELS.find((c) => c.id === v || c.name.toLowerCase() === v)?.id ?? ALIASES[v];
}

export function channelName(id: string): string {
  return CHANNELS.find((c) => c.id === id)?.name ?? "";
}

/** The contact detail a person's channel needs while it's missing ("email address"), else undefined. */
export function missingDetail(d: Pick<Deal, "kind" | "channel" | "email" | "link" | "phone" | "address">): string | undefined {
  if (d.kind !== "person") return undefined;
  const c = CHANNELS.find((c) => c.id === d.channel);
  return c && !d[c.field].trim() ? c.detail : undefined;
}
