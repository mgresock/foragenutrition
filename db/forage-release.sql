-- Additive changes for the web release. Preserve all existing user records.
alter table public.supplements add column if not exists frequency text default 'once daily';
alter table public.grocery_lists add column if not exists meal_plan jsonb default '[]';
alter table public.onboarding add column if not exists time_zone text;
create unique index if not exists profiles_one_customer on public.profiles(stripe_customer_id) where stripe_customer_id is not null;
create table if not exists public.billing_operations (
 user_id uuid primary key references auth.users(id) on delete cascade,
 owner_token uuid not null, expires_at timestamptz not null
);
alter table public.billing_operations enable row level security;
revoke all on public.billing_operations from public,anon,authenticated;
grant select,insert,update,delete on public.billing_operations to service_role;
create or replace function public.acquire_billing_lock(p_user uuid, p_token uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 insert into public.billing_operations(user_id,owner_token,expires_at)
 values(p_user,p_token,now()+interval '120 seconds')
 on conflict(user_id) do update set owner_token=p_token,expires_at=excluded.expires_at
 where public.billing_operations.expires_at < now();
 return found;
end $$;
revoke all on function public.acquire_billing_lock(uuid,uuid) from public,anon,authenticated;
grant execute on function public.acquire_billing_lock(uuid,uuid) to service_role;

-- Stable list ID. A failed replacement rolls back to the previous header and items.
create or replace function public.save_grocery_plan(p_list uuid,p_items jsonb,p_plan jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare u uuid := auth.uid(); lid uuid;
begin
 if u is null or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 500 then raise exception 'Invalid grocery list'; end if;
 if p_list is null then
   insert into public.grocery_lists(user_id,title,meal_plan) values(u,'Weekly Grocery List',p_plan) returning id into lid;
 else
   update public.grocery_lists set meal_plan=p_plan where id=p_list and user_id=u returning id into lid;
   if not found then raise exception 'List unavailable'; end if;
   delete from public.grocery_items where list_id=lid;
 end if;
 insert into public.grocery_items(list_id,name,quantity,estimated_price,store,category,checked,protein_g,ai_reason,sort_order)
 select lid,nullif(trim(i->>'name'),''),i->>'quantity',coalesce((i->>'estimatedPrice')::numeric,0),i->>'store',i->>'category',coalesce((i->>'checked')::boolean,false),(i->>'protein')::numeric,i->>'reason',n-1
 from jsonb_array_elements(p_items) with ordinality as rows(i,n);
 update public.grocery_lists set total_est=(select sum(estimated_price) from public.grocery_items where list_id=lid) where id=lid;
 return lid;
end $$;
revoke all on function public.save_grocery_plan(uuid,jsonb,jsonb) from public,anon;
grant execute on function public.save_grocery_plan(uuid,jsonb,jsonb) to authenticated;

create or replace function public.save_scanned_receipt(p_receipt jsonb,p_path text,p_date date)
returns uuid language plpgsql security invoker set search_path='' as $$
declare rid uuid; u uuid := auth.uid();
begin
 if u is null or split_part(p_path,'/',1) is distinct from u::text or
   coalesce(jsonb_array_length(p_receipt->'items'),0) not between 1 and 500 or
   nullif(trim(p_receipt->>'store'),'') is null or (p_receipt->>'total')::numeric is null
   then raise exception 'Invalid receipt'; end if;
 insert into public.receipts(user_id,store,receipt_date,total,image_path,ai_insight)
 values(u,p_receipt->>'store',p_date,(p_receipt->>'total')::numeric,p_path,p_receipt->>'aiInsight') returning id into rid;
 insert into public.receipt_items(receipt_id,name,price,category,healthy)
 select rid,i->>'name',(i->>'price')::numeric,i->>'category',(i->>'healthy')::boolean from jsonb_array_elements(p_receipt->'items') i;
 return rid;
end $$;
revoke all on function public.save_scanned_receipt(jsonb,text,date) from public,anon;
grant execute on function public.save_scanned_receipt(jsonb,text,date) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
('avatars','avatars',true,5242880,array['image/jpeg','image/png','image/webp','image/gif']),
('receipt-images','receipt-images',false,5242880,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict(id) do nothing;
drop policy if exists "Remove own receipt uploads" on storage.objects;
create policy "Remove own receipt uploads" on storage.objects for delete to authenticated
 using(bucket_id='receipt-images' and (storage.foldername(name))[1]=(select auth.uid())::text);

-- Keep the equivalent CRUD policies already installed by the original schema.
do $$ declare t text; begin
 foreach t in array array['grocery_items','grocery_lists'] loop
   if (select count(distinct cmd) from pg_policies where schemaname='public' and tablename=t and cmd in ('SELECT','UPDATE','DELETE','INSERT'))=4 then
     execute format('drop policy if exists %I on public.%I',case when t='grocery_items' then 'Users own their items' else 'Users own their lists' end,t);
   end if;
 end loop;
 if exists(select 1 from pg_policies where schemaname='public' and tablename='meal_logs' and policyname='Users can insert own meal logs') then
   drop policy if exists "Users can insert own logs" on public.meal_logs;
 end if;
end $$;
-- Evaluate the authenticated user once per statement. Keep each original predicate and role.
do $$ declare r record; begin
 for r in select * from pg_policies where schemaname='public' and (coalesce(qual,'')||coalesce(with_check,'')) like '%auth.uid()%' and (coalesce(qual,'')||coalesce(with_check,'')) not ilike '%select auth.uid()%' loop
   execute format('alter policy %I on public.%I ',r.policyname,r.tablename)
    || coalesce('using ('||replace(r.qual,'auth.uid()','(select auth.uid())')||') ','')
    || coalesce('with check ('||replace(r.with_check,'auth.uid()','(select auth.uid())')||')','');
 end loop;
end $$;
alter function public.random_friend_code() set search_path=pg_catalog;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
-- Keep the named performance indexes from performance-indexes.sql.
do $$ begin
 if to_regclass('public.idx_meal_logs_user_logged_at') is not null then drop index if exists public.meal_logs_user_date; end if;
 if to_regclass('public.idx_receipts_user_scanned_at') is not null then drop index if exists public.receipts_user; end if;
end $$;
