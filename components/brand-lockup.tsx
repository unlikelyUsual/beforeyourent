import { cn } from "cn";

/**
 * Icon from public/logo-mark.svg, wordmark in the site's serif heading font.
 * The SVG file also contains a <text> wordmark; the header does not use that
 * text, so the name matches every other heading.
 * Green and amber are the theme tokens (--primary, --brand-amber), the same
 * colours as the mark (#1F4D3A and #E2A33B).
 */
export function BrandLockup({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-primary", className)}>
      {/* The file is a small static SVG. next/image does not optimize SVG. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-mark.svg" alt="" width={32} height={32} className="size-8 shrink-0" />
      <span className="font-heading text-lg leading-none tracking-tight">
        Before<span className="text-brand-amber">You</span>Rent
      </span>
    </span>
  );
}
