import { createHmac, timingSafeEqual } from "node:crypto";

/*
 * The owner's session: a cookie holding when it runs out and a signature
 * of that, made with PIPELINE_SESSION_SECRET. Only the server knows the
 * secret, so only it can make one. There is one owner, so the cookie says
 * nothing about who; changing the secret signs everyone out.
 *
 * Kept free of Next's request APIs so the proxy (src/proxy.ts) can check
 * the cookie before a page is rendered, as well as the pages and actions
 * themselves (auth.ts).
 */

export const SESSION_COOKIE = "pipeline_session";
export const SESSION_DAYS = 30;

function secret(): string | undefined {
  const s = process.env.PIPELINE_SESSION_SECRET;
  return s && s.length >= 32 ? s : undefined;
}

function sign(expires: number, key: string): string {
  return createHmac("sha256", key).update(`pipeline-owner.${expires}`).digest("base64url");
}

/** A new session cookie value, or undefined if the secret isn't set. */
export function newSession(now = Date.now()): { value: string; expires: Date } | undefined {
  const key = secret();
  if (!key) return undefined;
  const expires = now + SESSION_DAYS * 24 * 60 * 60 * 1000;
  return { value: `${expires}.${sign(expires, key)}`, expires: new Date(expires) };
}

/** Whether a cookie value is a session this server made that hasn't run out. */
export function isValidSession(value: string | undefined, now = Date.now()): boolean {
  const key = secret();
  if (!key || !value) return false;
  const [exp, sig] = value.split(".");
  const expires = Number(exp);
  if (!Number.isSafeInteger(expires) || expires <= now || !sig) return false;
  const want = Buffer.from(sign(expires, key));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}
