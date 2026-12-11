import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { isOwner } from "@/pipeline/auth";
import { checkAuthorize, originOf, type AuthorizeRequest } from "@/pipeline/oauth";
import { authorizeApp } from "../../actions";
import Header from "../../header";
import { body, button, ghost, heading, small } from "../../ui";

export const metadata: Metadata = { title: "Connect an app", referrer: "no-referrer" };

const KEYS = ["client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "state", "resource"] as const;

/*
 * Where Claude sends the owner to connect to the pipeline (pipeline/oauth.ts):
 * signed in, they say whether this app may use it. Allowing sends a one-use
 * code back to the address the app registered.
 */
export default function AuthorizePage({ searchParams }: PageProps<"/pipeline/oauth/authorize">) {
  return (
    <>
      <Header />
      <Suspense fallback={<p className={`${small} text-black/55`}>Loading…</p>}>
        <Authorize searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Authorize({ searchParams }: { searchParams: PageProps<"/pipeline/oauth/authorize">["searchParams"] }) {
  const params = await searchParams;
  const q = Object.fromEntries(KEYS.map((k) => [k, typeof params[k] === "string" ? params[k] : ""])) as AuthorizeRequest;
  if (!(await isOwner())) {
    redirect(`/pipeline/login?next=${encodeURIComponent(`/pipeline/oauth/authorize?${new URLSearchParams(q)}`)}`);
  }
  const checked = await checkAuthorize(q, originOf(await headers()));
  if ("error" in checked) {
    return (
      <div className="mx-auto max-w-[calc(var(--grid)*20)]">
        <h1 className={heading}>Can’t connect</h1>
        <p className={`${body} text-black/70`}>{checked.error}</p>
      </div>
    );
  }

  return (
    <form action={authorizeApp} className="mx-auto flex max-w-[calc(var(--grid)*20)] flex-col gap-[var(--grid)]">
      {KEYS.map((k) => (
        <input key={k} type="hidden" name={k} value={q[k]} />
      ))}
      <h1 className={heading}>Connect {checked.client.name}?</h1>
      <p className={`${body} text-black/70`}>
        It will be able to read your pipeline and change it: add companies and people, edit them, move them along and log notes. It
        can’t delete anything or make share links. You can disconnect it at any time on the Claude page.
      </p>
      <p className={`${small} break-all text-black/45`}>Sends you back to {new URL(q.redirect_uri).origin}</p>
      <div className="flex gap-[calc(var(--grid)*0.5)]">
        <button type="submit" name="decision" value="allow" className={button}>
          Allow
        </button>
        <button type="submit" name="decision" value="deny" className={ghost}>
          Cancel
        </button>
      </div>
    </form>
  );
}
