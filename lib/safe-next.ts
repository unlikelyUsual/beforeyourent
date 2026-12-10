/**
 * Keeps redirect targets inside this site.
 * Sign-in links carry a `next` path, and that value comes from the query
 * string, so it has to be a relative path before we send anyone there.
 */

export function safeNextPath(value: string | null | undefined, fallback = "/") {
  if (!value) return fallback;
  if (!value.startsWith("/")) return fallback;
  if (value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (value.includes("://") || value.includes("\\")) return fallback;
  return value;
}
