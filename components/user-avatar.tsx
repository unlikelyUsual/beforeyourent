import { cn } from "cn";

type UserAvatarProps = {
  name: string;
  src?: string | null;
  size?: "sm" | "md";
  className?: string;
};

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

/** Circular avatar. Falls back to initials when no image URL is set. */
export function UserAvatar({ name, src, size = "sm", className }: UserAvatarProps) {
  const dim = size === "md" ? "size-10 text-sm" : "size-8 text-xs";
  if (src) {
    return (
      // External provider URLs (Google, etc.). next/image host allowlists are avoided on purpose.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        width={size === "md" ? 40 : 32}
        height={size === "md" ? 40 : 32}
        className={cn("shrink-0 rounded-full object-cover", dim, className)}
        referrerPolicy="no-referrer"
      />
    );
  }

  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-secondary font-medium text-secondary-foreground",
        dim,
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
