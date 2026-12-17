import Link from "next/link";
import type { ReactNode } from "react";
import { channelName, missingDetail } from "@/pipeline/channels";
import { stageName } from "@/pipeline/stages";
import { needsAttention, type LastAction } from "@/pipeline/stats";
import type { Deal } from "@/pipeline/store";
import { ago, figure, money, shortDate, small } from "./ui";

/**
 * One lead in a folder (folder-tree.tsx). The first line says who: a
 * person's name and role, or a company's name. The second, what happened
 * last and when, then the next step (NextStep) and when it's due (flagged
 * if overdue or stale). On the board the name opens the lead and `actions` holds its
 * buttons; a shared view leaves both out, and hides the value and notes
 * unless the link allows them. `showStage` names the stage, for folders
 * that hold more than one (parked, lost).
 */
export default function DealRow({
  deal: d,
  last,
  href,
  showValue = true,
  showNotes = false,
  showStage = false,
  showCompany = false,
  actions,
}: {
  deal: Deal;
  last?: LastAction;
  href?: string;
  showValue?: boolean;
  showNotes?: boolean;
  showStage?: boolean;
  showCompany?: boolean;
  actions?: ReactNode;
}) {
  const flag = needsAttention(d);
  const who = [d.role, showCompany && d.company].filter(Boolean).join(" · ");
  return (
    <li className={`${small} flex items-start gap-[calc(var(--grid)*0.5)] pb-[calc(var(--grid)*0.3)]`}>
      <div className="min-w-0 grow">
        <p className="truncate">
          {href ? (
            <Link href={href} className="text-[#282828] hover:underline">
              {d.name}
            </Link>
          ) : (
            <span className="text-[#282828]">{d.name}</span>
          )}
          {who && <span className="text-black/50"> · {who}</span>}
          {showStage && d.kind === "person" && <span className="text-black/50"> · {stageName(d.stage)}</span>}
          {d.fit && (
            <span className="ml-2 text-black/45">
              Fit <span className={figure}>{d.fit}</span>/5
            </span>
          )}
          {d.review === "to_review" && d.status === "active" && (
            <span className="ml-2 border border-[var(--theme)] px-1 text-[var(--theme)]">To review</span>
          )}
          {showValue && d.value && <span className={`${figure} ml-2 text-black/45`}>{money(Number(d.value))}</span>}
        </p>
        {d.review === "to_review" && d.fit_reason && <p className="line-clamp-2 text-black/65">{d.fit_reason}</p>}
        <p className="truncate text-black/55">
          {last && (
            <>
              <span className="text-black/70">{last.text}</span> <span className="text-black/40">{ago(last.at)}</span>
            </>
          )}
          {hasNextStep(d) && (
            <>
              {last && <span className="text-black/30"> · </span>}
              <NextStep deal={d} overdue={flag === "overdue"} />
            </>
          )}
          {flag && <span className="ml-2 bg-[var(--theme)] px-1 text-white">{flag === "overdue" ? "Overdue" : "Stale"}</span>}
        </p>
        {showNotes && d.notes && <p className="line-clamp-3 whitespace-pre-wrap text-black/55">{d.notes}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </li>
  );
}

function hasNextStep(d: Deal): boolean {
  return Boolean(d.next_step || (d.kind === "person" && d.channel));
}

/**
 * A lead's next step: the way to reach them, if chosen, then, while that
 * way's contact detail is missing, finding it first; then the step itself
 * and when it's due. "Next (Email): Find their email address first ·
 * Send the intro, 14 Dec".
 */
export function NextStep({ deal: d, overdue = false }: { deal: Deal; overdue?: boolean }) {
  if (!hasNextStep(d)) return null;
  const by = d.kind === "person" ? channelName(d.channel) : "";
  const missing = missingDetail(d);
  return (
    <>
      Next{by && ` (${by})`}:{" "}
      {missing && (
        <>
          <span className="text-[var(--theme)]">
            Find their {missing}
            {d.next_step && " first"}
          </span>
          {d.next_step && <span className="text-black/55"> · </span>}
        </>
      )}
      {d.next_step || (!missing && `${by === "Phone" ? "Call" : by === "Letter" ? "Write to" : "Message"} them`)}
      {d.next_due && <span className={`${figure} ml-1 ${overdue ? "text-[var(--theme)]" : "text-black/45"}`}>{shortDate(d.next_due)}</span>}
    </>
  );
}

/**
 * A company with its people under it, as a folder inside a stage's folder.
 * `people` is how many are in it here; `tree` is their FolderTree.
 */
export function CompanyGroup({ name, href, people, tree }: { name: string; href?: string; people: number; tree: ReactNode }) {
  return (
    <li className={small}>
      <p className="flex items-center gap-[calc(var(--grid)*0.3)] text-[#282828]">
        <svg viewBox="0 0 16 12" aria-hidden className="h-[0.85em] w-auto shrink-0 fill-none stroke-current" strokeWidth="1.2">
          <path d="M1 11V1.5h4.5l1.5 1.5H15V11z" strokeLinejoin="round" />
        </svg>
        {href ? (
          <Link href={href} className="hover:underline">
            {name}
          </Link>
        ) : (
          <span>{name}</span>
        )}
        <span className={`${figure} text-black/40`}>{people}</span>
      </p>
      {tree}
    </li>
  );
}

/**
 * A level's chute, at the end of its folder: the leads disqualified at
 * this stage, closed until opened.
 */
export function ChuteGroup({ count, tree }: { count: number; tree: ReactNode }) {
  return (
    <li className={small}>
      <details>
        <summary className="flex cursor-pointer list-none items-center gap-[calc(var(--grid)*0.3)] text-black/50 hover:text-[#282828] [&::-webkit-details-marker]:hidden">
          <span aria-hidden className="font-mono">↘</span>
          Disqualified here
          <span className={`${figure} text-black/40`}>{count}</span>
        </summary>
        {tree}
      </details>
    </li>
  );
}
