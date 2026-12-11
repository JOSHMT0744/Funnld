import Link from "next/link";
import Logo from "../logo";

/**
 * The top of every pipeline page: only the logo (../logo.tsx), leading
 * back to the board, or to `href` (a shared view's own page, since its
 * viewer can't open the board). Everything else is on the board itself.
 */
export default function Header({ href = "/pipeline" }: { href?: string }) {
  return (
    <header className="mb-[calc(var(--grid)*2)]">
      <Link href={href} aria-label="Pipeline" className="flex w-fit">
        <Logo />
      </Link>
    </header>
  );
}
