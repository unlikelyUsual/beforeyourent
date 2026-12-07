/** Shared by the server catalog and the search page. No Supabase imports. */

export const DIRECTORY_PAGE_SIZE = 48;

export type BuildingStats = {
  score: number | null;
  sampleCount: number;
  memberCount: number;
};
