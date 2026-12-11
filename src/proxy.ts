import { NextResponse, type NextRequest } from "next/server";
import { pipelineGate } from "./pipeline/gate";

// Sends anyone not signed in from /pipeline to its sign-in page
// (src/pipeline/gate.ts lists the paths that check their own tokens).
export function proxy(request: NextRequest) {
  return pipelineGate(request) ?? NextResponse.next();
}

export const config = {
  // Pages only: skip Next's own files and anything with a file extension.
  matcher: ["/((?!_next/|.*\\..*).*)"],
};
