-- BeforeYouRent directory schema.
--
-- Apply this file first, then 20251207180001_seed_samples.sql.
-- In the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Or, with the Supabase CLI: `npx supabase db push`.
--
-- Every table has Row Level Security.
--   * Anyone can read public rows (the anon key).
--   * A signed-in member can insert, update, and delete only their own rows.
--   * buildings are not member-owned. The import script uses the service
--     role key, which bypasses RLS. Members suggest a building instead.
--
-- Email addresses are never copied into these tables. They stay in auth.users,
-- which the anon key cannot read. Reviews show profiles.username only.

-- ---------------------------------------------------------------------------
-- Shared trigger: keep updated_at current.
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- True when text looks like an exact unit number ("unit 1204", "#1204").
-- A unit type such as "1-bedroom" does not match: the digits are not a
-- unit number, and "room" is not a separate word.
create or replace function public.text_has_exact_unit_number(value text)
returns boolean
language sql
immutable
as $$
  select coalesce(value, '') ~* '(^|[^[:alnum:]])(units?|rooms?|apts?|apartments?|flats?)[[:space:]]*(no\.?|number|#)?[[:space:]]*[0-9]{2,5}'
      or coalesce(value, '') ~ '#[0-9]{3,5}';
$$;

comment on function public.text_has_exact_unit_number(text) is
  'Rejects exact unit numbers in public review text. Unit types such as 1-bedroom stay allowed.';

-- ---------------------------------------------------------------------------
-- profiles: the public username chosen on first sign-in.
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_key unique (username),
  constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,20}$'),
  constraint profiles_username_reserved check (
    username not in ('admin', 'support', 'beforeyourent', 'anonymous', 'moderator', 'osm')
  )
);

comment on table public.profiles is
  'Public username for a signed-in user. Do not add an email column; email stays in auth.users.';

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

create policy "profiles are publicly readable"
  on public.profiles
  for select
  to anon, authenticated
  using (true);

create policy "users insert their own profile"
  on public.profiles
  for insert
  to authenticated
  with check (id = auth.uid());

create policy "users update their own profile"
  on public.profiles
  for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- When a username changes, public reviews follow it. Still no email.
create or replace function public.sync_review_author_label()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.reviews
  set author_label = new.username
  where user_id = new.id
    and is_sample = false;
  return new;
end;
$$;

revoke all on function public.sync_review_author_label() from public;
revoke all on function public.sync_review_author_label() from anon, authenticated;

create trigger profiles_sync_review_author
after update of username on public.profiles
for each row
when (old.username is distinct from new.username)
execute function public.sync_review_author_label();

-- ---------------------------------------------------------------------------
-- buildings: fictional samples, OpenStreetMap rows, and approved suggestions.
-- ---------------------------------------------------------------------------

create table public.buildings (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  name_th text,
  address_line text,
  street text,
  subdistrict text,
  district text,
  province text,
  postcode text,
  lat double precision,
  lng double precision,
  source text not null,
  source_id text not null,
  attribution text,
  is_sample boolean not null default false,
  illustrative_name boolean not null default false,
  year_opened integer,
  floors integer,
  unit_types text[] not null default '{}',
  amenities text[] not null default '{}',
  summary text,
  transit_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint buildings_slug_key unique (slug),
  constraint buildings_source_id_key unique (source, source_id),
  constraint buildings_source_check check (source in ('sample', 'osm', 'suggestion')),
  constraint buildings_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  constraint buildings_name_len check (char_length(name) between 1 and 180),
  constraint buildings_lat_lng_pair check (
    (lat is null and lng is null) or (lat is not null and lng is not null)
  )
);

comment on table public.buildings is
  'Directory. is_sample rows are fictional. source = osm rows must keep their ODbL attribution.';

comment on column public.buildings.attribution is
  'Credit line for the row. OpenStreetMap imports store © OpenStreetMap contributors (ODbL).';

create index buildings_district_idx on public.buildings (district);
create index buildings_name_idx on public.buildings (name);

create trigger buildings_set_updated_at
before update on public.buildings
for each row execute function public.set_updated_at();

alter table public.buildings enable row level security;

-- Public read. No insert/update/delete policy: members cannot edit the
-- directory. The importer connects with the service role and bypasses RLS.
create policy "buildings are publicly readable"
  on public.buildings
  for select
  to anon, authenticated
  using (true);

create view public.building_districts
with (security_invoker = true) as
select distinct district
from public.buildings
where district is not null and length(trim(district)) > 0;

comment on view public.building_districts is
  'Distinct district names for the search filter. security_invoker so RLS on buildings still applies.';

-- ---------------------------------------------------------------------------
-- reviews: building, unit type, or owner/agent. No exact unit numbers.
-- ---------------------------------------------------------------------------

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  -- Every review belongs to a building, including unit and owner reviews.
  building_id uuid not null references public.buildings (id) on delete cascade,
  -- Member reviews point at profiles (not auth.users) so a row cannot exist
  -- without the public username. Null only for fictional sample rows.
  -- Deleting the profile deletes that member's reviews.
  user_id uuid references public.profiles (id) on delete cascade,
  author_label text not null,
  kind text not null,
  stay_label text not null,
  unit_type text,
  persona_name text,
  persona_role text,
  ratings jsonb not null,
  title text not null,
  body text not null,
  pros text not null,
  cons text not null,
  tenancy_marked_verified boolean not null default false,
  is_sample boolean not null default false,
  sample_helpful_marks integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reviews_kind_check check (kind in ('building', 'unit', 'owner')),
  constraint reviews_role_check check (persona_role is null or persona_role in ('Owner', 'Agent')),
  constraint reviews_author_len check (char_length(author_label) between 2 and 40),
  constraint reviews_author_not_email check (position('@' in author_label) = 0),
  constraint reviews_title_len check (char_length(title) between 1 and 80),
  constraint reviews_body_len check (char_length(body) between 1 and 800),
  constraint reviews_pros_len check (char_length(pros) between 1 and 280),
  constraint reviews_cons_len check (char_length(cons) between 1 and 280),
  constraint reviews_stay_len check (char_length(stay_label) between 1 and 40),
  constraint reviews_sample_has_no_user check (is_sample = false or user_id is null),
  constraint reviews_member_has_profile check (is_sample = true or user_id is not null),
  constraint reviews_helpful_only_on_samples check (is_sample or sample_helpful_marks is null),
  constraint reviews_helpful_nonnegative check (sample_helpful_marks is null or sample_helpful_marks >= 0),
  constraint reviews_member_not_self_verified check (is_sample or tenancy_marked_verified = false),
  constraint reviews_unit_fields check (
    (kind = 'unit' and unit_type is not null) or (kind <> 'unit' and unit_type is null)
  ),
  constraint reviews_owner_fields check (
    (kind = 'owner' and persona_name is not null and persona_role is not null)
    or (kind <> 'owner' and persona_name is null and persona_role is null)
  ),
  constraint reviews_unit_type_shape check (
    unit_type is null
    or (
      char_length(unit_type) between 2 and 40
      and unit_type !~ '[0-9]{3,}'
      and public.text_has_exact_unit_number(unit_type) = false
    )
  ),
  constraint reviews_persona_len check (persona_name is null or char_length(persona_name) between 2 and 40),
  constraint reviews_persona_not_email check (persona_name is null or position('@' in persona_name) = 0),
  constraint reviews_no_exact_unit_number check (
    public.text_has_exact_unit_number(title) = false
    and public.text_has_exact_unit_number(body) = false
    and public.text_has_exact_unit_number(pros) = false
    and public.text_has_exact_unit_number(cons) = false
    and public.text_has_exact_unit_number(coalesce(persona_name, '')) = false
  ),
  constraint reviews_overall_score check ((ratings ->> 'overall') ~ '^[1-5]$')
);

comment on table public.reviews is
  'Public reviews. author_label is a username or the fictional sample byline, never an email. unit_type is a type such as 1-bedroom, never an exact unit number. A member has at most one row per building per subject (kind); saving again updates that row.';

comment on column public.reviews.user_id is
  'Foreign key to profiles. Required for member reviews. Sample rows leave it null.';

comment on column public.reviews.building_id is
  'Foreign key to buildings. Unit and owner reviews use this too; there is no separate unit-number column.';

-- Building pages filter on building_id. My reviews filters on user_id.
create index reviews_building_id_idx on public.reviews (building_id);
create index reviews_user_id_idx on public.reviews (user_id);

-- One review per member, per building, per subject (building, unit, or owner).
-- The app updates the existing row instead of inserting a second one.
-- Fictional sample rows are outside this rule so the seed can have several.
create unique index reviews_one_per_author_building_kind
  on public.reviews (user_id, building_id, kind)
  where is_sample = false;

create trigger reviews_set_updated_at
before update on public.reviews
for each row execute function public.set_updated_at();

alter table public.reviews enable row level security;

create policy "reviews are publicly readable"
  on public.reviews
  for select
  to anon, authenticated
  using (true);

create policy "members insert their own reviews"
  on public.reviews
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and is_sample = false
    and tenancy_marked_verified = false
    and sample_helpful_marks is null
    and author_label = (select username from public.profiles where id = auth.uid())
  );

create policy "members update their own reviews"
  on public.reviews
  for update
  to authenticated
  using (user_id = auth.uid() and is_sample = false)
  with check (
    user_id = auth.uid()
    and is_sample = false
    and tenancy_marked_verified = false
    and sample_helpful_marks is null
    and author_label = (select username from public.profiles where id = auth.uid())
  );

create policy "members delete their own reviews"
  on public.reviews
  for delete
  to authenticated
  using (user_id = auth.uid() and is_sample = false);

-- ---------------------------------------------------------------------------
-- building_suggestions: a member asks for a missing building.
-- Approval is an admin action (service role / SQL editor), not a self-serve flag.
-- ---------------------------------------------------------------------------

create table public.building_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  name_th text,
  address_line text,
  district text,
  notes text,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint building_suggestions_status_check check (status in ('pending', 'approved', 'rejected')),
  constraint building_suggestions_name_len check (char_length(name) between 2 and 180),
  constraint building_suggestions_notes_len check (notes is null or char_length(notes) <= 500)
);

comment on table public.building_suggestions is
  'Member-submitted buildings waiting for admin approval. Status stays pending until approve_building_suggestion() is run with the service role.';

create index building_suggestions_user_idx on public.building_suggestions (user_id);

create trigger building_suggestions_set_updated_at
before update on public.building_suggestions
for each row execute function public.set_updated_at();

alter table public.building_suggestions enable row level security;

create policy "suggestions are publicly readable"
  on public.building_suggestions
  for select
  to anon, authenticated
  using (true);

create policy "members insert their own suggestions"
  on public.building_suggestions
  for insert
  to authenticated
  with check (user_id = auth.uid() and status = 'pending');

create policy "members update their own pending suggestions"
  on public.building_suggestions
  for update
  to authenticated
  using (user_id = auth.uid() and status = 'pending')
  with check (user_id = auth.uid() and status = 'pending');

create policy "members delete their own pending suggestions"
  on public.building_suggestions
  for delete
  to authenticated
  using (user_id = auth.uid() and status = 'pending');

-- Copies an approved suggestion into buildings. Not granted to anon or
-- authenticated, so a member cannot approve their own row. Run it from the
-- SQL editor or with the service role:
--   select public.approve_building_suggestion('<suggestion uuid>');
create or replace function public.approve_building_suggestion(suggestion_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  suggestion public.building_suggestions%rowtype;
  new_slug text;
  building_id uuid;
begin
  select * into suggestion
  from public.building_suggestions
  where id = suggestion_id;

  if not found then
    raise exception 'Suggestion % not found', suggestion_id;
  end if;

  select id into building_id
  from public.buildings
  where source = 'suggestion'
    and source_id = 'suggestion/' || suggestion.id::text;

  if building_id is not null then
    update public.building_suggestions
    set status = 'approved'
    where id = suggestion.id;
    return building_id;
  end if;

  new_slug := trim(both '-' from regexp_replace(lower(suggestion.name), '[^a-z0-9]+', '-', 'g'));
  if new_slug is null or new_slug = '' or new_slug !~ '^[a-z0-9]' then
    new_slug := 'building';
  end if;
  new_slug := left(new_slug, 48) || '-' || substr(replace(suggestion.id::text, '-', ''), 1, 8);

  insert into public.buildings (
    slug,
    name,
    name_th,
    address_line,
    district,
    province,
    source,
    source_id,
    is_sample,
    illustrative_name,
    summary
  )
  values (
    new_slug,
    suggestion.name,
    suggestion.name_th,
    suggestion.address_line,
    suggestion.district,
    'Bangkok',
    'suggestion',
    'suggestion/' || suggestion.id::text,
    false,
    false,
    'Added from a member suggestion after approval.'
  )
  returning id into building_id;

  update public.building_suggestions
  set status = 'approved'
  where id = suggestion.id;

  return building_id;
end;
$$;

revoke all on function public.approve_building_suggestion(uuid) from public;
revoke all on function public.approve_building_suggestion(uuid) from anon, authenticated;
grant execute on function public.approve_building_suggestion(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Grants. RLS is the real guard; these grants let the API reach the tables.
-- ---------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;
grant select on public.buildings to anon, authenticated;
grant select on public.building_districts to anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant insert, update on public.profiles to authenticated;
grant select on public.reviews to anon, authenticated;
grant insert, update, delete on public.reviews to authenticated;
grant select on public.building_suggestions to anon, authenticated;
grant insert, update, delete on public.building_suggestions to authenticated;
grant execute on function public.text_has_exact_unit_number(text) to anon, authenticated;
