import Link from "next/link";

/** ProsVault app icon (same artwork as the favicon, src/app/icon.svg).
 * Decorative: the wordmark beside it carries the name. */
export function BrandMark() {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static SVG, no optimisation needed
    <img src="/icon.svg" alt="" aria-hidden="true" width={28} height={28} className="size-7 shrink-0 rounded-md" />
  );
}

/** "| by 3PandaLabs" attribution tag (3pandalabs/brand attribution/). A sibling of
 * the home link, never nested inside it, and never hidden at any width: on phones
 * it sits on its own line under the name, so the divider only shows from sm up. */
export function WordmarkTag() {
  return (
    <>
      <span aria-hidden className="mx-2 hidden h-3.5 w-px translate-y-[1px] bg-current align-middle opacity-20 sm:inline-block" />
      <a
        href="https://3pandalabs.com"
        target="_blank"
        rel="noopener noreferrer"
        className="whitespace-nowrap align-middle font-mono text-[10px] font-normal uppercase tracking-widest text-fg-muted hover:text-fg hover:underline"
      >
        by 3PandaLabs
      </a>
    </>
  );
}

/** Header logo: mark + name linking home, attribution as a sibling. */
export function Logo({ href = "/" }: { href?: string }) {
  return (
    <span className="inline-flex shrink-0 flex-col items-start sm:flex-row sm:items-center">
      <Link href={href} className="inline-flex items-center gap-2 text-lg font-semibold leading-tight text-fg">
        <BrandMark />
        ProsVault
      </Link>
      <WordmarkTag />
    </span>
  );
}
