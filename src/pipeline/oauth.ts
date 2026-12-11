import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { pipelineTitle } from "./config";
import { DIR, readText, serially } from "./store";

/*
 * OAuth for the MCP endpoint, so Claude (claude.ai and the desktop app's
 * chat, which can't send a fixed token) can connect as the owner. It's the
 * flow MCP asks for: the endpoint points to this server's metadata, Claude
 * registers itself (dynamic client registration), sends the owner to an
 * approval page only they can see signed in, and swaps the code it gets
 * back (checked with PKCE) for tokens.
 *
 * Everything is kept in oauth.json beside the CSVs: the clients, and only
 * hashes of the codes and tokens. An access token lasts an hour; a refresh
 * token 60 days, and is swapped for a new one each time it's used.
 * Disconnecting a client (on /pipeline/claude) deletes it and its tokens.
 */

const FILE = path.join(DIR, "oauth.json");
const CODE_TTL = 5 * 60 * 1000;
export const ACCESS_TTL = 60 * 60 * 1000;
const REFRESH_TTL = 60 * 24 * 60 * 60 * 1000;
// Registration is open to anyone (that's how it works), so cap how many
// clients that never got approved can pile up.
const MAX_CLIENTS = 50;

export type Client = {
  id: string;
  /** Only for clients that asked to authenticate with a secret. */
  secretHash?: string;
  name: string;
  redirectUris: string[];
  createdAt: string;
  /** When the owner approved it, if they have. */
  approvedAt?: string;
  lastUsedAt?: string;
};
type Code = { hash: string; clientId: string; redirectUri: string; challenge: string; expiresAt: number };
type Token = { hash: string; kind: "access" | "refresh"; clientId: string; expiresAt: number };
type State = { clients: Client[]; codes: Code[]; tokens: Token[] };

export class OAuthError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const secret = () => randomBytes(32).toString("base64url");

function same(a: string, b: string): boolean {
  const x = Buffer.from(hash(a));
  const y = Buffer.from(hash(b));
  return timingSafeEqual(x, y);
}

async function load(): Promise<State> {
  const text = await readText(FILE);
  const now = Date.now();
  const state: State = text ? JSON.parse(text) : { clients: [], codes: [], tokens: [] };
  state.codes = state.codes.filter((c) => c.expiresAt > now);
  state.tokens = state.tokens.filter((t) => t.expiresAt > now);
  return state;
}

async function save(state: State): Promise<void> {
  await mkdir(DIR, { recursive: true });
  const tmp = `${FILE}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(tmp, JSON.stringify(state, null, 2), "utf8");
  await rename(tmp, FILE);
}

/**
 * Reads, changes and writes oauth.json, one change at a time (the store's
 * queue). It's written even when the change is refused, so a code that
 * fails its checks is still used up.
 */
function change<T>(work: (state: State) => T): Promise<T> {
  return serially(async () => {
    const state = await load();
    try {
      const result = work(state);
      await save(state);
      return result;
    } catch (e) {
      if (e instanceof OAuthError) await save(state);
      throw e;
    }
  });
}

// ---------------------------------------------------------------- addresses

/** This site's address as the client sees it (behind Caddy, from its forwarded headers). */
export function origin(request: Request): string {
  return originOf(request.headers, request.url);
}

export function originOf(headers: Headers, fallback = "http://localhost"): string {
  const url = new URL(fallback);
  const proto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || url.protocol.replace(":", "");
  const host = headers.get("x-forwarded-host")?.split(",")[0]?.trim() || headers.get("host") || url.host;
  return `${proto}://${host}`;
}

export const MCP_PATH = "/pipeline/mcp";

export function resourceMetadata(base: string) {
  return {
    resource: `${base}${MCP_PATH}`,
    authorization_servers: [base],
    bearer_methods_supported: ["header"],
    resource_name: pipelineTitle(),
  };
}

export function serverMetadata(base: string) {
  return {
    issuer: base,
    authorization_endpoint: `${base}/pipeline/oauth/authorize`,
    token_endpoint: `${base}/pipeline/oauth/token`,
    registration_endpoint: `${base}/pipeline/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    scopes_supported: ["pipeline"],
  };
}

// ---------------------------------------------------------------- registering

function okRedirect(uri: unknown): uri is string {
  if (typeof uri !== "string" || uri.length > 500) return false;
  try {
    const u = new URL(uri);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
    return (u.protocol === "https:" || (u.protocol === "http:" && local)) && !u.hash;
  } catch {
    return false;
  }
}

/** Dynamic client registration (RFC 7591): a new client, with a secret if it asked for one. */
export function register(body: Record<string, unknown>) {
  const uris = body.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10 || !uris.every(okRedirect)) {
    throw new OAuthError("invalid_redirect_uri", "redirect_uris must be 1 to 10 https addresses (or http on localhost).");
  }
  const method = typeof body.token_endpoint_auth_method === "string" ? body.token_endpoint_auth_method : "none";
  if (!["none", "client_secret_post", "client_secret_basic"].includes(method)) {
    throw new OAuthError("invalid_client_metadata", `Unsupported token_endpoint_auth_method ${method}.`);
  }
  const name = typeof body.client_name === "string" && body.client_name.trim() ? body.client_name.trim().slice(0, 80) : "Unnamed app";
  const clientSecret = method === "none" ? undefined : secret();
  const client: Client = {
    id: `c_${randomBytes(12).toString("base64url")}`,
    ...(clientSecret ? { secretHash: hash(clientSecret) } : {}),
    name,
    redirectUris: uris as string[],
    createdAt: new Date().toISOString(),
  };
  return change((state) => {
    const unapproved = state.clients.filter((c) => !c.approvedAt);
    if (unapproved.length >= MAX_CLIENTS) {
      const oldest = unapproved.sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
      state.clients = state.clients.filter((c) => c.id !== oldest.id);
    }
    state.clients.push(client);
    return {
      client_id: client.id,
      ...(clientSecret ? { client_secret: clientSecret, client_secret_expires_at: 0 } : {}),
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: client.name,
      redirect_uris: client.redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: method,
    };
  });
}

// ---------------------------------------------------------------- approving

export type AuthorizeRequest = {
  client_id: string;
  redirect_uri: string;
  response_type: string;
  code_challenge: string;
  code_challenge_method: string;
  state: string;
  resource: string;
};

/**
 * Checks a request to the approval page. Problems with the client or where
 * to send the owner back are shown on the page (sending them anywhere would be
 * unsafe); the rest go back to the client as an OAuth error.
 */
export async function checkAuthorize(
  q: AuthorizeRequest,
  base: string,
): Promise<{ client: Client } | { error: string; redirect?: string }> {
  const client = (await load()).clients.find((c) => c.id === q.client_id);
  if (!client) return { error: "This app isn’t registered here. Try connecting it again." };
  if (!client.redirectUris.includes(q.redirect_uri)) return { error: "This app asked to be sent somewhere it didn’t register." };
  const back = (code: string, description: string) => {
    const u = new URL(q.redirect_uri);
    u.searchParams.set("error", code);
    u.searchParams.set("error_description", description);
    if (q.state) u.searchParams.set("state", q.state);
    return { error: description, redirect: u.toString() };
  };
  if (q.response_type !== "code") return back("unsupported_response_type", "Only response_type=code is supported.");
  if (!q.code_challenge || q.code_challenge_method !== "S256") return back("invalid_request", "PKCE with S256 is required.");
  if (q.resource && q.resource.replace(/\/$/, "") !== `${base}${MCP_PATH}`) return back("invalid_target", "Unknown resource.");
  return { client };
}

/** After the owner approves: a one-use code, and where to send it. */
export async function approve(q: AuthorizeRequest, base: string): Promise<string> {
  const checked = await checkAuthorize(q, base);
  if ("error" in checked) throw new OAuthError("invalid_request", checked.error);
  const code = secret();
  await change((state) => {
    state.codes.push({
      hash: hash(code),
      clientId: q.client_id,
      redirectUri: q.redirect_uri,
      challenge: q.code_challenge,
      expiresAt: Date.now() + CODE_TTL,
    });
    const client = state.clients.find((c) => c.id === q.client_id);
    if (client) client.approvedAt = new Date().toISOString();
  });
  const u = new URL(q.redirect_uri);
  u.searchParams.set("code", code);
  if (q.state) u.searchParams.set("state", q.state);
  return u.toString();
}

/** Where to send the owner back when they say no. */
export function denied(q: AuthorizeRequest): string {
  const u = new URL(q.redirect_uri);
  u.searchParams.set("error", "access_denied");
  if (q.state) u.searchParams.set("state", q.state);
  return u.toString();
}

// ---------------------------------------------------------------- tokens

function issue(state: State, clientId: string) {
  const access = secret();
  const refresh = secret();
  const now = Date.now();
  state.tokens.push({ hash: hash(access), kind: "access", clientId, expiresAt: now + ACCESS_TTL });
  state.tokens.push({ hash: hash(refresh), kind: "refresh", clientId, expiresAt: now + REFRESH_TTL });
  const client = state.clients.find((c) => c.id === clientId);
  if (client) client.lastUsedAt = new Date().toISOString();
  return {
    access_token: access,
    token_type: "Bearer",
    expires_in: ACCESS_TTL / 1000,
    refresh_token: refresh,
    scope: "pipeline",
  };
}

/** The token endpoint: a code (with its PKCE verifier) or a refresh token, for new tokens. */
export function exchange(form: URLSearchParams, basicAuth: string | null) {
  let clientId = form.get("client_id") ?? "";
  let clientSecret = form.get("client_secret") ?? "";
  if (basicAuth?.startsWith("Basic ")) {
    const [id, pw] = Buffer.from(basicAuth.slice(6), "base64").toString().split(":");
    clientId = decodeURIComponent(id ?? "");
    clientSecret = decodeURIComponent(pw ?? "");
  }
  return change((state) => {
    const client = state.clients.find((c) => c.id === clientId);
    if (!client) throw new OAuthError("invalid_client", "Unknown client.", 401);
    if (client.secretHash && !(clientSecret && same(hash(clientSecret), client.secretHash))) {
      throw new OAuthError("invalid_client", "Wrong client secret.", 401);
    }

    const grant = form.get("grant_type");
    if (grant === "authorization_code") {
      const code = state.codes.find((c) => c.hash === hash(form.get("code") ?? ""));
      if (!code || code.clientId !== client.id) throw new OAuthError("invalid_grant", "That code is wrong, used or out of date.");
      state.codes = state.codes.filter((c) => c !== code);
      if (code.redirectUri !== form.get("redirect_uri")) throw new OAuthError("invalid_grant", "redirect_uri doesn’t match.");
      const verifier = form.get("code_verifier") ?? "";
      const challenge = createHash("sha256").update(verifier).digest("base64url");
      if (!verifier || !same(challenge, code.challenge)) throw new OAuthError("invalid_grant", "PKCE check failed.");
      return issue(state, client.id);
    }
    if (grant === "refresh_token") {
      const token = state.tokens.find((t) => t.kind === "refresh" && t.hash === hash(form.get("refresh_token") ?? ""));
      if (!token || token.clientId !== client.id) throw new OAuthError("invalid_grant", "That refresh token is wrong or out of date.");
      state.tokens = state.tokens.filter((t) => t !== token);
      return issue(state, client.id);
    }
    throw new OAuthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
  });
}

/** Whether a bearer token is a live access token. */
export async function isAccessToken(token: string): Promise<boolean> {
  if (!token) return false;
  const h = hash(token);
  return (await load()).tokens.some((t) => t.kind === "access" && t.hash === h);
}

// ---------------------------------------------------------------- managing

/** Clients the owner has approved, with whether they still hold a token. */
export async function connections(): Promise<(Client & { live: boolean })[]> {
  const state = await load();
  return state.clients
    .filter((c) => c.approvedAt)
    .map((c) => ({ ...c, live: state.tokens.some((t) => t.clientId === c.id) }))
    .sort((a, b) => (b.lastUsedAt ?? "").localeCompare(a.lastUsedAt ?? ""));
}

/** Disconnects a client: it and its tokens are deleted at once. */
export function disconnect(clientId: string): Promise<void> {
  return change((state) => {
    state.clients = state.clients.filter((c) => c.id !== clientId);
    state.tokens = state.tokens.filter((t) => t.clientId !== clientId);
    state.codes = state.codes.filter((c) => c.clientId !== clientId);
  });
}
