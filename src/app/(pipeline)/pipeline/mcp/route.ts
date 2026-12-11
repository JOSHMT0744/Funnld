import { createHash, timingSafeEqual } from "node:crypto";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { pipelineServer } from "@/pipeline/mcp";
import { isAccessToken, MCP_PATH, origin } from "@/pipeline/oauth";

/*
 * /pipeline/mcp: the pipeline's MCP server (pipeline/mcp.ts), over
 * Streamable HTTP. Every request needs a bearer token, one of two kinds:
 *
 *   - PIPELINE_MCP_TOKEN, a fixed token for Claude Code:
 *       claude mcp add --transport http pipeline https://<your-site>/pipeline/mcp \
 *         --header "Authorization: Bearer <PIPELINE_MCP_TOKEN>"
 *   - an OAuth access token (pipeline/oauth.ts), for Claude's chat apps,
 *     which find out how to get one from the 401 below.
 *
 * It keeps no sessions: each request gets a fresh server and answers with
 * plain JSON, so there's nothing to hold open between calls.
 */

function fixedTokenMatches(token: string): boolean {
  const want = process.env.PIPELINE_MCP_TOKEN;
  if (!want || want.length < 32 || !token) return false;
  // Compared as hashes, so the comparison takes the same time whatever the length.
  const a = createHash("sha256").update(token).digest();
  const b = createHash("sha256").update(want).digest();
  return timingSafeEqual(a, b);
}

async function authorized(request: Request): Promise<boolean> {
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return false;
  const token = header.slice(7).trim();
  return fixedTokenMatches(token) || (await isAccessToken(token));
}

function unauthorized(request: Request): Response {
  const metadata = `${origin(request)}/.well-known/oauth-protected-resource${MCP_PATH}`;
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32001, message: "Unauthorized" }, id: null },
    { status: 401, headers: { "WWW-Authenticate": `Bearer realm="pipeline", resource_metadata="${metadata}"` } },
  );
}

async function handle(request: Request): Promise<Response> {
  if (!(await authorized(request))) return unauthorized(request);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  const server = pipelineServer();
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    // With JSON responses the answer is complete once handleRequest returns.
    await server.close();
  }
}

export const POST = handle;

// Without sessions there's no stream to open (GET) or session to end (DELETE).
export async function GET(request: Request) {
  if (!(await authorized(request))) return unauthorized(request);
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}
export const DELETE = GET;
