import "server-only";
import { scrypt, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { isValidSession, newSession, SESSION_COOKIE } from "./session";

/*
 * Signing in to the pipeline. There is one account, the owner's: the passphrase
 * is stored only as a hash, in PIPELINE_PASSWORD_HASH, made with
 * deploy/pipeline-secrets.mjs as "scrypt:<salt>:<hash>" in hex (colons, not
 * dollar signs, so .env files don't try to expand it).
 *
 * Every page and every action calls requireOwner(); the proxy also sends
 * anyone without a session to the sign-in page, but that is only for
 * convenience, not the check that counts.
 */

export const LOGIN_PATH = "/pipeline/login";

/**
 * Whether this request comes from the owner, signed in. Marks the page as
 * rendered per request first (connection), since the answer depends on
 * the time as well as the cookie, and so does everything after it.
 */
export async function isOwner(): Promise<boolean> {
  await connection();
  return isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Sends anyone else to the sign-in page. */
export async function requireOwner(): Promise<void> {
  if (!(await isOwner())) redirect(LOGIN_PATH);
}

/** Whether sign-in is set up on this server at all. */
export function isConfigured(): boolean {
  return Boolean(process.env.PIPELINE_PASSWORD_HASH && newSession());
}

function scryptAsync(password: string, salt: Buffer, length: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, length, { N: 16384, r: 8, p: 1 }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

async function passphraseMatches(passphrase: string): Promise<boolean> {
  const [kind, saltHex, hashHex] = (process.env.PIPELINE_PASSWORD_HASH ?? "").split(":");
  if (kind !== "scrypt" || !saltHex || !hashHex) return false;
  const want = Buffer.from(hashHex, "hex");
  const got = await scryptAsync(passphrase, Buffer.from(saltHex, "hex"), want.length);
  return timingSafeEqual(want, got);
}

// Failed attempts, kept in memory (one server process): at most 5 from one
// address and 20 in all in any 15 minutes, after which sign-in waits.
const WINDOW = 15 * 60 * 1000;
const PER_ADDRESS = 5;
const OVERALL = 20;
const failures = new Map<string, number[]>();

function recent(key: string, now: number): number[] {
  const list = (failures.get(key) ?? []).filter((t) => now - t < WINDOW);
  failures.set(key, list);
  return list;
}

async function clientAddress(): Promise<string> {
  // Caddy, in front, sets X-Forwarded-For; its first entry is the visitor.
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

export type SignInResult = { ok: true } | { ok: false; message: string };

/** Checks the passphrase and, if it's right, sets the session cookie. */
export async function signIn(passphrase: string): Promise<SignInResult> {
  if (!isConfigured()) return { ok: false, message: "Sign-in isn’t set up on this server yet." };

  const now = Date.now();
  const address = await clientAddress();
  if (recent(address, now).length >= PER_ADDRESS || recent("*", now).length >= OVERALL) {
    return { ok: false, message: "Too many tries. Wait a quarter of an hour." };
  }

  if (!passphrase || passphrase.length > 500 || !(await passphraseMatches(passphrase))) {
    recent(address, now).push(now);
    recent("*", now).push(now);
    return { ok: false, message: "That’s not it." };
  }

  failures.delete(address);
  const session = newSession(now)!;
  (await cookies()).set(SESSION_COOKIE, session.value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/pipeline",
    expires: session.expires,
  });
  return { ok: true };
}

export async function signOut(): Promise<void> {
  (await cookies()).delete({ name: SESSION_COOKIE, path: "/pipeline" });
}
