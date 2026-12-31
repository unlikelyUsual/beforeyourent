-- Track OSM object versions and soft-removals for the Geofabrik import.
-- Reviews and other member content stay on buildings.id; we never delete the row
-- when a building drops out of the extract.

alter table public.buildings
  add column if not exists osm_version integer,
  add column if not exists last_seen_at timestamptz,
  add column if not exists removed_at timestamptz;

comment on column public.buildings.osm_version is
  'OpenStreetMap object version from the Geofabrik extract. Null for non-OSM rows. Used to skip unchanged imports.';

comment on column public.buildings.last_seen_at is
  'When this OSM id was last present in a Geofabrik import run.';

comment on column public.buildings.removed_at is
  'Set when the OSM id is missing from a full import. Null means the building is still in the extract. Rows are kept so reviews stay attached.';

create index if not exists buildings_osm_active_idx
  on public.buildings (source, removed_at)
  where source = 'osm';

create index if not exists buildings_removed_at_idx
  on public.buildings (removed_at)
  where removed_at is not null;

-- Directory filters should ignore soft-removed OSM rows.
create or replace view public.building_districts
with (security_invoker = true) as
select distinct district
from public.buildings
where district is not null
  and length(trim(district)) > 0
  and removed_at is null;

comment on view public.building_districts is
  'Distinct district names for the search filter. Soft-removed OSM rows are excluded.';

-- The 42-square Overpass checkpoint is obsolete. Weekly Geofabrik imports
-- process the whole Bangkok extract in one run.
drop table if exists public.osm_import_state;
