import { NextResponse, type NextRequest } from "next/server";
import { isValidSession, SESSION_COOKIE } from "./session";

/*
 * Keeps /pipeline behind its sign-in page, for the app's proxy (proxy.ts)
 * to call first. Anyone there without the owner's session is sent to sign
 * in, then back to the page they asked for (?next=), except at:
 *
 *   /pipeline/login               the sign-in page itself
 *   /pipeline/s/<token>           share links, which check their own token (shares.ts)
 *   /pipeline/mcp                 the MCP endpoint, which checks its bearer token
 *   /pipeline/oauth/register      the OAuth endpoints Claude calls itself (oauth.ts)
 *   /pipeline/oauth/token
 *
 * The pages and actions check the session again themselves (auth.ts);
 * this only saves rendering them first. Returns undefined for any path
 * that isn't the pipeline's, or that may go on.
 */
const OPEN = new Set(["/pipeline/login", "/pipeline/mcp", "/pipeline/oauth/register", "/pipeline/oauth/token"]);

export function pipelineGate(request: NextRequest): NextResponse | undefined {
  const { pathname, search } = request.nextUrl;
  if (pathname !== "/pipeline" && !pathname.startsWith("/pipeline/")) return undefined;
  if (OPEN.has(pathname) || pathname.startsWith("/pipeline/s/")) return undefined;
  if (isValidSession(request.cookies.get(SESSION_COOKIE)?.value)) return undefined;
  const login = new URL("/pipeline/login", request.url);
  if (pathname !== "/pipeline") login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}
