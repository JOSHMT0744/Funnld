#!/usr/bin/env node
// Makes the two settings the pipeline's sign-in needs (src/pipeline/auth.ts):
//
//   node deploy/pipeline-secrets.mjs
//
// It asks for the passphrase (not shown as you type), then prints:
//   PIPELINE_PASSWORD_HASH    the passphrase, hashed with scrypt
//   PIPELINE_SESSION_SECRET   a new random key that signs session cookies
// Put both in the app's .env on the server (and .env.local to try it
// locally). Run it again to change the passphrase; a new session secret
// signs out every browser that's signed in.
//
//   node deploy/pipeline-secrets.mjs --mcp-token
//
// prints only PIPELINE_MCP_TOKEN, a new key for the MCP endpoint
// (/pipeline/mcp, for Claude Code and other MCP clients). Put it in the same .env; a new one
// stops the old one working.
import { randomBytes, scryptSync } from "node:crypto";

if (process.argv.includes("--mcp-token")) {
  console.log(`PIPELINE_MCP_TOKEN=${randomBytes(32).toString("hex")}`);
  process.exit(0);
}

function ask(question) {
  return new Promise((resolve) => {
    const { stdin, stdout } = process;
    stdout.write(question);
    if (!stdin.isTTY) {
      // Piped in: read one line.
      let data = "";
      stdin.setEncoding("utf8");
      stdin.on("data", (c) => (data += c));
      stdin.on("end", () => resolve(data.split(/\r?\n/)[0]));
      return;
    }
    let value = "";
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    stdin.on("data", function onKey(key) {
      for (const ch of key) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onKey);
          stdout.write("\n");
          resolve(value);
          return;
        }
        if (ch === "\u0003") process.exit(130); // Ctrl+C
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else value += ch;
      }
    });
  });
}

const passphrase = await ask("Passphrase (16+ characters): ");
if (passphrase.length < 16) {
  console.error("Too short: use at least 16 characters (a few random words is good).");
  process.exit(1);
}
if (process.stdin.isTTY) {
  const again = await ask("Again: ");
  if (again !== passphrase) {
    console.error("They don't match.");
    process.exit(1);
  }
}

// N=16384, r=8, p=1: the same as auth.ts checks with.
const salt = randomBytes(16);
const hash = scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });

console.log("");
console.log(`PIPELINE_PASSWORD_HASH=scrypt:${salt.toString("hex")}:${hash.toString("hex")}`);
console.log(`PIPELINE_SESSION_SECRET=${randomBytes(32).toString("hex")}`);
