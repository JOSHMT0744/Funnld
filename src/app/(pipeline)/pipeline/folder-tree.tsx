import type { ReactNode } from "react";

/**
 * What's in a folder, drawn as a tree: each item hangs off a line down the
 * left side. `items` are the rows (each an <li>); `footer` sits at the end
 * of the tree, like a last entry. The folder itself is the bar above it
 * (funnel.tsx).
 */
export default function FolderTree({
  items,
  empty = "Nobody here yet.",
  footer,
}: {
  items: ReactNode[];
  empty?: string;
  footer?: ReactNode;
}) {
  return (
    <ul
      className={
        // Each entry draws its own piece of the tree: a tick out to it, and
        // the line down past it, which stops at the last one.
        "ml-[calc(var(--grid)*0.5)] font-sans text-[length:calc(var(--grid)*0.4/var(--cap))] leading-[var(--grid)] " +
        "[&>li]:relative [&>li]:pl-[calc(var(--grid)*0.8)] " +
        "[&>li]:before:absolute [&>li]:before:left-0 [&>li]:before:top-[calc(var(--grid)*0.5)] [&>li]:before:w-[calc(var(--grid)*0.5)] [&>li]:before:border-t [&>li]:before:border-black/25 " +
        "[&>li]:after:absolute [&>li]:after:left-0 [&>li]:after:top-0 [&>li]:after:bottom-0 [&>li]:after:border-l [&>li]:after:border-black/25 " +
        "[&>li:last-child]:after:bottom-auto [&>li:last-child]:after:h-[calc(var(--grid)*0.5)]"
      }
    >
      {items.length ? items : <li className="text-black/45">{empty}</li>}
      {footer && <li>{footer}</li>}
    </ul>
  );
}
