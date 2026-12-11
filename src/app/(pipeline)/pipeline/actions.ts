"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireOwner, signIn, signOut } from "@/pipeline/auth";
import { approve, checkAuthorize, denied, disconnect, originOf, type AuthorizeRequest } from "@/pipeline/oauth";
import { saveSettings } from "@/pipeline/settings";
import { createShare, DURATIONS, revokeShare, type Duration } from "@/pipeline/shares";
import { ICP_FIELDS } from "@/pipeline/targeting";
import {
  addDeal,
  addNote,
  bringBack,
  deleteDeal,
  disqualify,
  EDITABLE,
  getDeal,
  importDeals,
  PipelineError,
  previewImport,
  stepStage,
  updateDeal,
  type DealInput,
  type ImportMode,
  type ImportPlan,
} from "@/pipeline/store";

/*
 * Everything the pipeline's pages change goes through here. Each action
 * can be called by anyone who can post to the site, not only from these
 * pages, so each checks for the owner's session first (requireOwner), and the
 * store checks every value it's given.
 */

export type FormState = { error?: string; saved?: number };

/** A problem with the input becomes a message on the form; anything else is a real error. */
function asMessage(e: unknown): FormState {
  if (e instanceof PipelineError) return { error: e.message };
  throw e;
}

function str(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
}

function dealFields(form: FormData): DealInput {
  const input: DealInput = {};
  for (const key of EDITABLE) if (form.has(key)) input[key] = str(form, key);
  return input;
}

// ---------------------------------------------------------------- signing in

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const result = await signIn(str(form, "passphrase"));
  if (!result.ok) return { error: result.message };
  // Back to the page that asked for sign-in, if it's one of the pipeline's own.
  const next = str(form, "next");
  redirect(/^\/pipeline\/[^/\\]/.test(next) ? next : "/pipeline");
}

export async function logout(): Promise<void> {
  await signOut();
  redirect("/pipeline/login");
}

// ---------------------------------------------------------------- leads

export async function createDeal(_: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  let id: string;
  try {
    id = (await addDeal({ ...dealFields(form), kind: str(form, "kind") || "person" })).id;
  } catch (e) {
    return asMessage(e);
  }
  redirect(`/pipeline/deals/${id}`);
}

export async function saveDeal(_: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  try {
    await updateDeal(str(form, "id"), dealFields(form), str(form, "change_note"));
  } catch (e) {
    return asMessage(e);
  }
  refresh();
  return { saved: Date.now() };
}

/** The ← and → buttons on the board: one stage back or on. */
export async function step(form: FormData): Promise<void> {
  await requireOwner();
  try {
    await stepStage(str(form, "id"), str(form, "by") === "-1" ? -1 : 1);
  } catch (e) {
    if (!(e instanceof PipelineError)) throw e;
  }
  refresh();
}

/**
 * A chute on the board: drops a lead out at its stage with a reason (for a
 * person, optionally their company too).
 */
export async function disqualifyLead(_: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  try {
    await disqualify(str(form, "id"), str(form, "reason"), form.get("company") === "on");
  } catch (e) {
    return asMessage(e);
  }
  refresh();
  return { saved: Date.now() };
}

/** Brings a disqualified or parked lead back into the funnel where it was. */
export async function revive(form: FormData): Promise<void> {
  await requireOwner();
  try {
    await bringBack(str(form, "id"));
  } catch (e) {
    if (!(e instanceof PipelineError)) throw e;
  }
  refresh();
}

export async function note(_: FormState, form: FormData): Promise<FormState> {
  await requireOwner();
  try {
    await addNote(str(form, "id"), str(form, "note"));
  } catch (e) {
    return asMessage(e);
  }
  refresh();
  return { saved: Date.now() };
}

export async function remove(form: FormData): Promise<void> {
  await requireOwner();
  await deleteDeal(str(form, "id"));
  redirect("/pipeline");
}

// ---------------------------------------------------------------- import

const MAX_IMPORT = 900_000; // characters; actions accept about 1 MB

export type ImportState = { plan?: ImportPlan; done?: boolean; error?: string };

export async function checkImport(text: string): Promise<ImportState> {
  await requireOwner();
  if (text.length > MAX_IMPORT) return { error: "That file is too big (keep it under about 900 KB)." };
  return { plan: await previewImport(text) };
}

export async function runImport(text: string, mode: ImportMode): Promise<ImportState> {
  await requireOwner();
  if (text.length > MAX_IMPORT) return { error: "That file is too big (keep it under about 900 KB)." };
  if (mode !== "merge" && mode !== "replace") return { error: "Choose merge or replace." };
  const plan = await importDeals(text, mode);
  return { plan, done: plan.errors.length === 0 };
}

// ---------------------------------------------------------------- targeting

export type TargetingState = { error?: string; saved?: number };

export async function saveTargeting(_: TargetingState, form: FormData): Promise<TargetingState> {
  await requireOwner();
  try {
    await saveSettings({
      icp: Object.fromEntries(ICP_FIELDS.map((f) => [f.key, str(form, f.key)])),
      dailyTarget: str(form, "dailyTarget"),
      weeklyResearch: str(form, "weeklyResearch"),
    });
  } catch (e) {
    return asMessage(e);
  }
  refresh();
  return { saved: Date.now() };
}

/** Keep or Reject on a company research found: kept stays; rejected is marked lost. */
export async function review(form: FormData): Promise<void> {
  await requireOwner();
  const id = str(form, "id");
  try {
    if (str(form, "decision") === "keep") await updateDeal(id, { review: "kept" });
    else await updateDeal(id, { review: "kept", status: "lost" }, "Rejected in review");
  } catch (e) {
    if (!(e instanceof PipelineError)) throw e;
  }
  refresh();
}

// ---------------------------------------------------------------- connecting Claude

function authorizeRequest(form: FormData): AuthorizeRequest {
  const keys = ["client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "state", "resource"] as const;
  return Object.fromEntries(keys.map((k) => [k, str(form, k)])) as AuthorizeRequest;
}

/** The approval page's buttons: allow sends a code back to the app, deny an error. */
export async function authorizeApp(form: FormData): Promise<void> {
  await requireOwner();
  const q = authorizeRequest(form);
  const base = originOf(await headers());
  const checked = await checkAuthorize(q, base);
  if ("error" in checked) {
    if (checked.redirect) redirect(checked.redirect);
    throw new Error(checked.error);
  }
  redirect(str(form, "decision") === "allow" ? await approve(q, base) : denied(q));
}

export async function disconnectApp(form: FormData): Promise<void> {
  await requireOwner();
  await disconnect(str(form, "id"));
  refresh();
}

// ---------------------------------------------------------------- share links

export type ShareState = { error?: string; token?: string; label?: string };

export async function makeShare(_: ShareState, form: FormData): Promise<ShareState> {
  await requireOwner();
  const scope = str(form, "scope") === "deal" ? "deal" : "funnel";
  const dealId = str(form, "deal");
  try {
    const deal = scope === "deal" ? await getDeal(dealId) : undefined;
    if (scope === "deal" && !deal) throw new PipelineError("Choose the deal to share.");
    const duration = str(form, "duration");
    const { share, token } = await createShare({
      label: str(form, "label") || deal?.name || "",
      scope,
      dealId,
      duration: (Object.hasOwn(DURATIONS, duration) ? duration : "7d") as Duration,
      showNotes: form.get("notes") === "on",
      showValues: form.get("values") === "on",
      showLinks: form.get("links") === "on",
    });
    refresh();
    return { token, label: share.label };
  } catch (e) {
    return asMessage(e);
  }
}

export async function endShare(form: FormData): Promise<void> {
  await requireOwner();
  await revokeShare(str(form, "id"));
  refresh();
}
