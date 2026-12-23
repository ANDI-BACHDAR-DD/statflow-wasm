import Link from "next/link";

/** A raincloud plot in its smallest form: a skewed distribution, and below it the observations. */
export const Logo = ({ href = "/" }: { href?: string }) => (
  <Link href={href} className="inline-flex items-center gap-2 text-xl font-bold tracking-tight">
    <svg viewBox="0 0 28 28" className="size-7" aria-hidden>
      <path d="M1 18C3.500 18 4 3 9 3c5.500 0 5.500 13 18 15z" fill="var(--color-brand)" />
      <g fill="var(--color-group-a)"><circle cx="5" cy="24" r="2" /><circle cx="10" cy="24" r="2" /><circle cx="15" cy="24" r="2" /><circle cx="24" cy="24" r="2" /></g>
    </svg>
    StatFlow
  </Link>
);
