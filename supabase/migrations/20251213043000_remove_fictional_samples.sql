-- Remove fictional sample buildings and reviews from production.
-- Real directory rows are OpenStreetMap / suggestions only after this.

delete from public.reviews
where is_sample = true;

delete from public.buildings
where is_sample = true
   or source = 'sample';
