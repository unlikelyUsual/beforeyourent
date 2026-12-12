/**
 * Pulls an avatar URL from Supabase Auth user metadata.
 * Google OAuth usually sets `avatar_url` or `picture`.
 */

export function avatarFromAuthMetadata(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const record = metadata as Record<string, unknown>;
  for (const key of ["avatar_url", "picture"]) {
    const value = record[key];
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (/^https:\/\//i.test(trimmed)) return trimmed.slice(0, 500);
    }
  }
  return null;
}
