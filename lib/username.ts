/**
 * Public usernames. These are the only name a review shows.
 * Email addresses live in Supabase Auth and are not stored on profiles.
 */

const USERNAME = /^[a-z0-9_]{3,20}$/;

const RESERVED = new Set(["admin", "support", "beforeyourent", "anonymous", "moderator", "osm"]);

export function normalizeUsername(value: string) {
  return value.trim().toLowerCase();
}

export function usernameError(value: string) {
  if (!USERNAME.test(value)) {
    return "Use 3–20 characters: lowercase letters, numbers, and underscores.";
  }
  if (RESERVED.has(value)) return "That username is reserved.";
  return null;
}
