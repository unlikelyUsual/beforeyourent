-- Building photos from OpenStreetMap tags, and profile avatars for reviews.
-- image_url is usually an http(s) link from the OSM `image` tag or Wikimedia Commons.
-- avatar_url is filled from Google (or another provider) when the member signs in,
-- and can be updated later. Both columns are optional.

alter table public.buildings
  add column if not exists image_url text;

comment on column public.buildings.image_url is
  'Optional photo URL from OpenStreetMap (image or wikimedia_commons). Not scraped from Google.';

alter table public.profiles
  add column if not exists avatar_url text;

comment on column public.profiles.avatar_url is
  'Optional avatar URL. Often copied from the auth provider (e.g. Google) on first sign-in.';

comment on table public.profiles is
  'Public username and optional avatar. Email stays in auth.users and is never selected here.';
