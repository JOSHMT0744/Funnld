"use client";

import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { flushSync } from "react-dom";

// Each stage's bar is this much narrower than the one above, as a share of
// the pyramid's width, half taken off each side.
const STEP = 6.5;

/** A stage: how many are in it, how many were disqualified at it (`out`), and its folder. */
export type Level = { id: string; name: string; count: number; out?: number; folder: ReactNode };

/*
 * The funnel as a centred pyramid: a stack of bars, each narrower than the
 * one above, showing how many active deals are in that stage. Clicking a
 * bar opens it in place, with no page load: the other bars go, the chosen
 * one moves to the top and widens to the full width, and its folder (the
 * deals in it, rendered on the server and passed in) opens beneath.
 * Clicking the bar again, or Escape, closes it. `side` are folders shown
 * under the pyramid (parked, lost), which open the same way; `summary`
 * shows under the pyramid while nothing is open.
 *
 * The move is a view transition where the browser has them (and motion
 * isn't reduced): each bar is named, so the browser animates it from where
 * it was to where it is.
 */
export default function Funnel({ levels, side = [], summary }: { levels: Level[]; side?: Level[]; summary?: ReactNode }) {
  const [open, setOpen] = useState<string>();
  const chosen = [...levels, ...side].find((l) => l.id === open);

  function choose(id: string | undefined) {
    const go = () => flushSync(() => setOpen(id));
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!still && document.startViewTransition) document.startViewTransition(go);
    else go();
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(undefined);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (chosen) {
    return (
      <div className="mx-auto w-full max-w-[calc(var(--grid)*30)]">
        <Bar level={chosen} on onClick={() => choose(undefined)} style={{ width: "100%" }} />
        <div className="mt-[calc(var(--grid)*0.6)]">{chosen.folder}</div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[calc(var(--grid)*30)] flex-col gap-[var(--grid)]">
      <ol className="flex flex-col gap-[calc(var(--grid)*0.4)]">
        {levels.map((l, i) => (
          <li key={l.id}>
            <Bar level={l} onClick={() => choose(l.id)} style={{ width: `${100 - i * STEP}%` }} />
          </li>
        ))}
      </ol>
      {summary}
      {side.length > 0 && (
        <div className="flex justify-center gap-[var(--grid)]">
          {side.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => choose(l.id)}
              className="flex items-center gap-[calc(var(--grid)*0.3)] font-sans text-[length:calc(var(--grid)*0.4/var(--cap))] leading-[var(--grid)] text-black/60 hover:text-[#282828]"
              style={{ viewTransitionName: `bar-${l.id}` }}
            >
              <FolderIcon />
              <span>{l.name}</span>
              <span className="font-mono tabular-nums text-black/40">{l.count}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Bar({ level, on, onClick, style }: { level: Level; on?: boolean; onClick: () => void; style: CSSProperties }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={on ?? false}
      title={on ? "Back to the funnel" : undefined}
      className={`relative mx-auto flex h-[calc(var(--grid)*1.5)] items-center justify-center gap-[calc(var(--grid)*0.3)] border px-[calc(var(--grid)*1.4)] font-sans text-[length:calc(var(--grid)*0.45/var(--cap))] transition-colors ${
        on
          ? "border-[var(--theme)] bg-[var(--theme)] text-white"
          : "border-black/40 bg-[#f0ede6] text-[#282828] hover:bg-[#e6e1d6]"
      }`}
      style={{ ...style, viewTransitionName: `bar-${level.id}` }}
    >
      {on ? (
        <span className="absolute left-[calc(var(--grid)*0.4)] flex">
          <FolderIcon open />
        </span>
      ) : (
        !!level.out && (
          // The chute: how many dropped out here.
          <span
            title={`${level.out} disqualified at this stage`}
            className="absolute left-[calc(var(--grid)*0.4)] font-mono tabular-nums text-[length:calc(var(--grid)*0.34/var(--cap))] text-black/55"
          >
            ↘{level.out}
          </span>
        )
      )}
      <span className="truncate">{level.name}</span>
      <span
        className={`absolute right-[calc(var(--grid)*0.4)] font-mono tabular-nums text-[length:calc(var(--grid)*0.38/var(--cap))] ${
          on || level.count ? "" : "text-black/30"
        }`}
      >
        {on ? `${level.count} · ✕` : level.count}
      </span>
    </button>
  );
}

/** A folder icon, a little over a cap height. */
function FolderIcon({ open }: { open?: boolean }) {
  return (
    <svg viewBox="0 0 16 12" aria-hidden className="h-[0.85em] w-auto shrink-0 fill-none stroke-current" strokeWidth="1.2">
      {open ? (
        <path d="M1 11V1.5h4.5l1.5 1.5H13v2M1 11l2.5-6H15l-2.5 6z" strokeLinejoin="round" />
      ) : (
        <path d="M1 11V1.5h4.5l1.5 1.5H15V11z" strokeLinejoin="round" />
      )}
    </svg>
  );
}
