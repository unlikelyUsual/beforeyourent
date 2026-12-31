# BeforeYouRent

A Next.js app for reading Bangkok rental notes. Buildings, unit types, and owners or agents are rated separately. Exact unit numbers are not collected, and a public review shows a username, never an email.

Connect Supabase to load the directory. Without the env vars the home page stays empty locally. Railway always runs live mode and the build fails if `NEXT_PUBLIC_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_ANON_KEY` are missing. Rows come from OpenStreetMap (real names and locations under the [Open Database License](https://opendatacommons.org/licenses/odbl/)) and from approved member suggestions.

## Prerequisites

- Node.js 20 or newer
- npm 10 or newer

```bash
node -v
npm -v
```

## Local setup

```bash
npm ci
cp .env.example .env.local
# fill NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

```bash
npm run lint
npm run typecheck
npm run build
npm start
```

`npm start` serves the production build on port 3000 unless you pass `-p`.

## Connect Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Apply SQL migrations (pick one path):

   **Automatic (recommended).** Install the [Supabase CLI](https://supabase.com/docs/guides/cli), then:

   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npm run db:status   # shows which migration files are already on the remote
   npm run db:push     # runs only the new ones
   ```

   `db push` compares files in `supabase/migrations/` to the remote `supabase_migrations` table and applies anything missing. It does not re-run migrations that already succeeded.

   On GitHub, the workflow `.github/workflows/supabase-migrate.yml` does the same check-and-push when migration files land on `main` (or when you run it by hand). Add these repository secrets first:

   - `SUPABASE_ACCESS_TOKEN` — [Account → Access Tokens](https://supabase.com/dashboard/account/tokens)
   - `SUPABASE_PROJECT_ID` — Project Settings → General → Reference ID
   - `SUPABASE_DB_PASSWORD` — Project Settings → Database → Database password

   **Manual.** In the dashboard SQL Editor, run the files in `supabase/migrations/` **in order** (including later files such as `building_images_and_avatars`, `remove_fictional_samples`, and `geofabrik_import_tracking`).

3. Copy `.env.example` to `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (only the import script uses this)
   
   Find the URL and keys under **Project Settings → API**. The service role key bypasses Row Level Security. Do not prefix it with `NEXT_PUBLIC_` and do not put it in client code.
4. Restart `npm run dev`. Next.js reads `.env.local` at startup, and `NEXT_PUBLIC_` values are also baked in at build time.
5. **Authentication → URL configuration**
   - Site URL: `http://localhost:3000` (and the Railway URL in production, e.g. `https://beforeyourent-production.up.railway.app`)
   - Redirect URLs: `http://localhost:3000/auth/callback` and `https://beforeyourent-production.up.railway.app/auth/callback`

### Railway (production)

The Railway service must have these variables (build and runtime):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Optional for the import script if you ever run it on Railway: `SUPABASE_SERVICE_ROLE_KEY`.

`npm run build` calls `scripts/check-railway-env.mjs`, which exits non-zero on Railway when those public vars are missing, so the host cannot ship demo mode by accident.
6. **Authentication → Providers**
   - Email: leave it on. Magic links use the “Magic Link” email template. The free SMTP has a low rate limit. Open the link in the same browser you requested it from.
   - Google: create an OAuth client in Google Cloud. The authorized redirect URI Google needs is `https://YOUR_PROJECT.supabase.co/auth/v1/callback`. Paste the client id and secret into the Google provider in Supabase.

Sign in from the header. The first time, you pick a unique username. That username is what reviews show. The email stays in Supabase Auth and is not copied into `profiles` or `reviews`.

Posting a review requires sign-in. The review route is blocked in `middleware.ts` and checked again on the server. Each member can have one review per building per subject (the building, a unit type, or an owner or agent). Saving again updates that row. **My reviews** lists them across buildings.

### Import buildings from OpenStreetMap

Do not scrape Google Maps. The importer downloads the [Geofabrik Thailand extract](https://download.geofabrik.de/asia/thailand.html) (`.osm.pbf`), cuts it to the Bangkok bounding box with [osmium](https://osmcode.org/osmium-tool/), and keeps named residential buildings (`building=apartments|residential|condominium|dormitory`, `building=yes` with a residential `building:use`, and named `landuse=residential`). Install `osmium-tool` before running locally (`apt install osmium-tool` on Debian/Ubuntu).

```bash
# Downloads the extract (first time), writes data/osm-buildings.json, does not touch the database.
npm run import:buildings:dry

# Full write to Supabase. Needs the service role key.
npm run import:buildings

# Reuse a PBF already on disk:
npm run import:buildings -- --dry-run --pbf data/geofabrik/thailand-latest.osm.pbf --skip-download
```

Apply migrations through `npm run db:push` or the migrate Action so `buildings` has `osm_version`, `last_seen_at`, and `removed_at` (see `supabase/migrations/20251230100000_geofabrik_import_tracking.sql`). The upsert key is `(source, source_id)`. Unchanged OSM versions are skipped; higher versions update; new ids insert; ids missing from the extract are soft-removed (`removed_at` set, row kept) so reviews stay attached. Soft-removed buildings are hidden from the directory and map. Each row stores the attribution `© OpenStreetMap contributors (ODbL)`.

A full Bangkok run is on the order of a few thousand buildings after the residential/name filter (fine for the Supabase free tier). The landing page map pins recent buildings with coordinates. Labels prefer English. When OSM provided an `image` or Wikimedia Commons tag, that photo is stored on the row.

`.github/workflows/import-buildings.yml` runs the import weekly at 10:00 Bangkok time (Monday), and you can start it by hand. Add the two secrets `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to the GitHub repository first. The manual run has a dry-run option that reports insert/update/skip/removal counts without writing.

A later “add a building” box could use the **Google Places API** (Autocomplete) and store only the `place_id` plus the fields that request is allowed to cache. That is not scraping, and it is not built here. Missing buildings can be suggested from **Suggest a building**; an admin approves one in the SQL editor:

```sql
select public.approve_building_suggestion('suggestion-uuid-here');
```

That function is granted to `service_role` only, so a member cannot approve their own suggestion.

## What is stored

| Table | Who can read | Who can write |
| --- | --- | --- |
| `profiles` | Anyone (username + optional avatar) | The signed-in user, their own row |
| `buildings` | Anyone | Nobody with the anon key. The importer uses the service role |
| `reviews` | Anyone | The author can insert, update, and delete their own rows |
| `building_suggestions` | Anyone | The author, and only while the status is `pending` |

`reviews.building_id` references `buildings`. `reviews.user_id` references `profiles`. Both are indexed. Unit and owner reviews still point at the building. There is no column for an exact unit number. A unique index allows one review per user, building, and subject.

## Files

```text
app/layout.tsx                         Header, banner, footer
app/page.tsx                           Building search
app/buildings/[slug]/page.tsx          Building detail
app/buildings/[slug]/review/page.tsx   Review form
app/my-reviews/page.tsx                Signed-in member’s reviews
app/login/page.tsx                     Email link and Google
app/account/username/page.tsx          First-sign-in username
app/auth/callback/route.ts             Finishes sign-in
app/suggest-building/page.tsx          Missing-building suggestion
middleware.ts                          Session refresh and review-route guard
lib/catalog.ts                         Supabase directory reads
lib/supabase/                          Browser client, server client, middleware helper
supabase/migrations/                   SQL, including Row Level Security
scripts/import-buildings-osm.ts        OpenStreetMap import
public/logo-mark.svg                   Icon
public/logo.svg                        Full lockup (the header draws the wordmark in HTML)
```

The header uses `public/logo-mark.svg` next to the name set in the site’s serif heading font. Green `#1F4D3A` and amber `#E2A33B` are the `--primary` and `--brand-amber` theme tokens. `app/icon.svg` is the favicon. `app/apple-icon.tsx` and `app/opengraph-image.tsx` draw the same mark for the home screen and link previews.
