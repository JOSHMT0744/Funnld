import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { requireOwner } from "@/pipeline/auth";
import { connections, MCP_PATH, originOf } from "@/pipeline/oauth";
import { disconnectApp } from "../actions";
import Header from "../header";
import { body, figure, heading, shortDate, small } from "../ui";

export const metadata: Metadata = { title: "Claude" };

const section = `${small} mb-[calc(var(--grid)*0.3)] uppercase tracking-[0.08em] text-black/45`;
const code = "block overflow-x-auto whitespace-pre bg-black/[0.04] px-[calc(var(--grid)*0.4)] py-[calc(var(--grid)*0.3)] font-mono text-[length:calc(var(--grid)*0.36/var(--cap))]";

export default function ClaudePage() {
  return (
    <>
      <Header />
      <Suspense fallback={<p className={`${small} text-black/55`}>Loading…</p>}>
        <Claude />
      </Suspense>
    </>
  );
}

/*
 * How to connect Claude to the pipeline (the MCP endpoint, mcp/route.ts),
 * and the apps the owner has let in, each of which can be disconnected.
 */
async function Claude() {
  await requireOwner();
  const url = `${originOf(await headers())}${MCP_PATH}`;
  const apps = await connections();
  const tokenSet = (process.env.PIPELINE_MCP_TOKEN ?? "").length >= 32;

  return (
    <div className="mx-auto flex max-w-[calc(var(--grid)*30)] flex-col gap-[calc(var(--grid)*1.5)]">
      <h1 className={heading}>Claude</h1>

      <section>
        <h2 className={section}>Claude chat · web, desktop and mobile</h2>
        <ol className={`${body} list-decimal pl-[var(--grid)] text-black/75`}>
          <li>In Claude, open Settings → Connectors → Add custom connector.</li>
          <li>Name it Pipeline, with this address:</li>
        </ol>
        <code className={code}>{url}</code>
        <p className={`${body} mt-[calc(var(--grid)*0.3)] text-black/75`}>
          Connect, and Claude sends you here to sign in and allow it. Then turn it on in a chat from the tools menu.
        </p>
      </section>

      <section>
        <h2 className={section}>Claude Code</h2>
        <code className={code}>{`claude mcp add --transport http pipeline ${url} --header "Authorization: Bearer <token>"`}</code>
        <p className={`${small} mt-[calc(var(--grid)*0.3)] text-black/55`}>
          The token is PIPELINE_MCP_TOKEN in the server’s .env ({tokenSet ? "set" : "not set yet: make one with node deploy/pipeline-secrets.mjs --mcp-token"}).
        </p>
      </section>

      <section>
        <h2 className={section}>Connected apps</h2>
        {apps.length === 0 ? (
          <p className={`${small} text-black/45`}>None yet.</p>
        ) : (
          <ul className="flex flex-col">
            {apps.map((a) => (
              <li key={a.id} className={`${small} flex items-center gap-[var(--grid)] border-t border-black/10 py-[calc(var(--grid)*0.3)]`}>
                <span className="grow text-[#282828]">
                  {a.name}
                  <span className="text-black/45">
                    {" "}
                    · allowed <span className={figure}>{shortDate(a.approvedAt ?? a.createdAt)}</span>
                    {a.lastUsedAt && (
                      <>
                        {" "}
                        · last signed in <span className={figure}>{shortDate(a.lastUsedAt)}</span>
                      </>
                    )}
                    {!a.live && " · signed out"}
                  </span>
                </span>
                <form action={disconnectApp}>
                  <input type="hidden" name="id" value={a.id} />
                  <button type="submit" className="text-black/50 underline underline-offset-[0.2em] hover:text-[#282828]">
                    Disconnect
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
