import type { Metadata } from "next";
import type { ReactNode } from "react";

// Never in search results, and nothing here is followed.
export const metadata: Metadata = {
  title: { default: "Pipeline", template: "%s · Pipeline" },
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

/*
 * The sales pipeline, for its owner only (see src/pipeline/). A plain
 * white page with only the logo at the top (header.tsx), and no visitor
 * analytics. The
 * (pipeline) folder is a route group: it doesn't appear in URLs.
 */
export default function PipelineLayout({ children }: { children: ReactNode }) {
  return (
    <div data-pipeline className="min-h-svh bg-white text-[#282828]">
      <div className="mx-auto max-w-[calc(var(--grid)*48)] px-[max(var(--grid),var(--safe-x))] pb-[calc(var(--grid)*3)] pt-[max(calc(var(--grid)*2),calc(var(--safe-top)+var(--grid)))] md:px-[calc(var(--grid)*2)]">
        {children}
      </div>
    </div>
  );
}
