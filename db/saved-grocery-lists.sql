-- Named copies of a grocery list. Kept apart from grocery_lists because the
-- newest row there is the current list. Safe to run more than once.
create table if not exists public.saved_grocery_lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  items jsonb not null check (octet_length(items::text) <= 400000),
  meal_plan jsonb not null default '[]'
    check (jsonb_typeof(meal_plan) = 'array' and octet_length(meal_plan::text) <= 200000),
  -- Set by the trigger, so the overview never has to download the items.
  item_count integer not null,
  total_cents integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null
);
create unique index if not exists saved_grocery_lists_user_name
  on public.saved_grocery_lists (user_id, lower(name));

-- updated_at is the version the browser cache compares, so only the database sets it.
create or replace function public.prepare_saved_grocery_list()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  new.name := btrim(new.name);
  if jsonb_typeof(new.items) is distinct from 'array' or jsonb_array_length(new.items) not between 1 and 500 then
    raise exception 'Invalid saved list' using errcode = '22023';
  end if;
  new.item_count := jsonb_array_length(new.items);
  select coalesce(sum(round(coalesce((i->>'estimatedPrice')::numeric, 0) * 100)), 0)
    into new.total_cents from jsonb_array_elements(new.items) i;
  new.updated_at := clock_timestamp();
  if tg_op = 'INSERT' and (select count(*) from public.saved_grocery_lists where user_id = new.user_id) >= 50 then
    raise exception 'Saved list limit reached' using errcode = '54000';
  end if;
  return new;
end $$;
revoke all on function public.prepare_saved_grocery_list() from public, anon, authenticated;
drop trigger if exists prepare_saved_grocery_list on public.saved_grocery_lists;
create trigger prepare_saved_grocery_list before insert or update on public.saved_grocery_lists
  for each row execute function public.prepare_saved_grocery_list();

alter table public.saved_grocery_lists enable row level security;
drop policy if exists "Users manage own saved lists" on public.saved_grocery_lists;
create policy "Users manage own saved lists" on public.saved_grocery_lists for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.saved_grocery_lists from public, anon, authenticated;
grant select, delete, insert (name, items, meal_plan), update (name, items, meal_plan)
  on public.saved_grocery_lists to authenticated;
grant all on public.saved_grocery_lists to service_role;

-- Tell the API about the new table right away.
notify pgrst, 'reload schema';
