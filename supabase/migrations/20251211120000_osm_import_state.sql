-- Remembers how far the daily OpenStreetMap import has walked the Bangkok grid.
-- The import script uses the service role, which bypasses Row Level Security.
-- The anon key cannot read or write this table. There is no public policy.

create table public.osm_import_state (
  id text primary key,
  tile_index integer not null default 0,
  tile_count integer not null,
  cycle integer not null default 1,
  pending jsonb not null default '[]'::jsonb,
  buildings_upserted integer not null default 0,
  last_tile_label text,
  updated_at timestamptz not null default now()
);

comment on table public.osm_import_state is
  'Checkpoint for the daily OSM import. tile_index is the next grid square. pending holds buildings from the current square that did not fit in today''s batch.';

create index buildings_osm_lat_lng_idx
  on public.buildings (lat, lng)
  where source = 'osm';

alter table public.osm_import_state enable row level security;

create trigger osm_import_state_set_updated_at
before update on public.osm_import_state
for each row execute function public.set_updated_at();
