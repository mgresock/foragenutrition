-- Apply after forage-release.sql. Existing lists keep using the profile default
-- until the next generation. Zero records an explicit "No limit" selection.
alter table public.onboarding add column if not exists target_weight_kg numeric(7,3)
  check (target_weight_kg between 35 and 250);
alter table public.grocery_lists add column if not exists budget_cents integer
  check (budget_cents between 0 and 9999999);

-- Keep the original function for recipe imports and older app versions.
create or replace function public.save_budgeted_grocery_plan(
  p_list uuid, p_items jsonb, p_plan jsonb, p_budget_cents integer
) returns uuid language plpgsql security invoker set search_path='' as $$
declare
  lid uuid;
  total numeric;
begin
  if p_budget_cents is null or p_budget_cents not between 0 and 9999999 then
    raise exception 'Invalid grocery budget';
  end if;
  if exists (select from jsonb_array_elements(p_items) i
    where jsonb_typeof(i->'estimatedPrice') is distinct from 'number'
       or (i->>'estimatedPrice')::numeric <= 0
       or (i->>'estimatedPrice')::numeric <> round((i->>'estimatedPrice')::numeric,2)) then
    raise exception 'Invalid item estimate';
  end if;
  lid := public.save_grocery_plan(p_list,p_items,p_plan);
  update public.grocery_lists set budget_cents=p_budget_cents
    where id=lid and user_id=auth.uid() returning total_est into total;
  if not found or total is null or (p_budget_cents>0 and total*100>p_budget_cents) then
    raise exception 'Could not save within budget';
  end if;
  return lid;
end $$;
revoke all on function public.save_budgeted_grocery_plan(uuid,jsonb,jsonb,integer) from public,anon;
grant execute on function public.save_budgeted_grocery_plan(uuid,jsonb,jsonb,integer) to authenticated;
