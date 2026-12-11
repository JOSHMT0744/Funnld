/*
 * The logo at the top of every page (pipeline/header.tsx): a funnel and
 * the name, one grid cell tall. Replace it with your own.
 */
export default function Logo() {
  return (
    <span className="flex h-[var(--grid)] items-center gap-[calc(var(--grid)*0.25)] text-[#282828]">
      <svg viewBox="0 0 24 24" aria-hidden className="h-full w-auto">
        <path d="M2 3h20l-7.5 9v7l-5 3V12z" fill="var(--theme)" />
      </svg>
      <span className="font-sans text-[length:calc(var(--grid)*0.55/var(--cap))] font-semibold tracking-tight">Funnld</span>
    </span>
  );
}
