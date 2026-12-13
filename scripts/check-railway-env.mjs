/**
 * Railway must never ship demo mode. Fail the build when the public
 * Supabase URL/anon key are missing on a Railway host.
 */

const onRailway = Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID);
if (!onRailway) {
  process.exit(0);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";
const missing = [];
if (!url) missing.push("NEXT_PUBLIC_SUPABASE_URL");
if (!anon) missing.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");

if (missing.length > 0) {
  console.error(
    [
      "Railway production build requires Supabase live mode.",
      `Missing: ${missing.join(", ")}.`,
      "Add them under the beforeyourent service → Variables, then redeploy.",
      "Demo mode is only for local development without env vars.",
    ].join("\n"),
  );
  process.exit(1);
}

console.log("Railway env check: Supabase public vars present (live mode).");
