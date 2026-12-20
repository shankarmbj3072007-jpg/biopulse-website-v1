-- Run in Supabase SQL Editor when PostgREST reports PGRST205 for public.profiles.
-- This does not create, rename, or duplicate any tables.
do $$
begin
  if to_regclass('public.profiles') is null then
    raise exception 'public.profiles does not exist. Apply supabase/schema.sql before reloading the API schema.';
  end if;
end;
$$;

notify pgrst, 'reload schema';

select table_schema, table_name
from information_schema.tables
where table_schema = 'public'
  and table_name = 'profiles';
