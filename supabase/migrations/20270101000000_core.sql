-- One table holds every record of every page. Row-level security keeps it to its owner,
-- and a signed-out device loses access at once, not when its token runs out.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- One person only: once the owner's account exists, nobody else can make one.
create function private.gate_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(4270101);
  if exists (select 1 from auth.users) then
    raise exception 'This dashboard is private.';
  end if;
  return new;
end $$;
revoke all on function private.gate_signup() from public;
create trigger gate_signup before insert on auth.users for each row execute function private.gate_signup();

create function private.session_alive() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s
    where s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = auth.uid()
  )
$$;
revoke all on function private.session_alive() from public;
grant execute on function private.session_alive() to authenticated;

create table public.records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 200),
  kind text not null check (length(kind) between 1 and 60),
  data jsonb not null default '{}',
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  purged boolean not null default false,
  seq bigint not null,
  primary key (user_id, id)
);
create unique index records_seq on public.records (user_id, seq);

create sequence private.record_seq;
-- Numbers are handed out one writer at a time per person, so a device that has read up to
-- seq N can never miss a smaller number that commits later.
create function private.stamp_seq() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  new.seq := nextval('private.record_seq');
  return new;
end $$;
revoke all on function private.stamp_seq() from public;
create trigger stamp_seq before insert or update on public.records for each row execute function private.stamp_seq();

alter table public.records enable row level security;
revoke all on public.records from anon, authenticated;
grant select, insert, update on public.records to authenticated;
create policy own_read on public.records for select to authenticated
  using (user_id = (select auth.uid()) and (select private.session_alive()));
create policy own_insert on public.records for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.session_alive()));
create policy own_update on public.records for update to authenticated
  using (user_id = (select auth.uid()) and (select private.session_alive()))
  with check (user_id = (select auth.uid()) and (select private.session_alive()));

-- Saves a batch. An older edit never overwrites a newer one.
create function public.push_records(rows jsonb) returns void
language sql security invoker set search_path = '' as $$
  insert into public.records as r (id, kind, data, created_at, updated_at, deleted_at, purged, seq)
  select x.id, x.kind, coalesce(x.data, '{}'), x.created_at, x.updated_at, x.deleted_at, coalesce(x.purged, false), 0
  from jsonb_to_recordset(rows) as x (id text, kind text, data jsonb, created_at bigint, updated_at bigint, deleted_at bigint, purged boolean)
  order by x.id
  on conflict (user_id, id) do update
    set kind = excluded.kind, data = excluded.data, created_at = excluded.created_at,
        updated_at = excluded.updated_at, deleted_at = excluded.deleted_at, purged = excluded.purged
    where excluded.updated_at > r.updated_at
$$;
revoke all on function public.push_records(jsonb) from public, anon;
grant execute on function public.push_records(jsonb) to authenticated;

-- False means this device was signed out from somewhere else.
create function public.am_i_signed_in() returns boolean
language sql stable security invoker set search_path = '' as $$ select private.session_alive() $$;
revoke all on function public.am_i_signed_in() from public, anon;
grant execute on function public.am_i_signed_in() to authenticated;

create function public.list_devices()
returns table (id uuid, signed_in timestamptz, last_seen timestamptz, user_agent text, this_one boolean)
language sql stable security definer set search_path = '' as $$
  select s.id, s.created_at, greatest(s.updated_at, s.refreshed_at at time zone 'utc', s.created_at), s.user_agent,
         s.id = (auth.jwt() ->> 'session_id')::uuid
  from auth.sessions s
  where s.user_id = auth.uid() and private.session_alive()
  order by 5 desc, 3 desc
$$;
revoke all on function public.list_devices() from public, anon;
grant execute on function public.list_devices() to authenticated;

create function public.sign_out_device(device uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.session_alive() then return false; end if;
  delete from auth.sessions s where s.id = device and s.user_id = auth.uid();
  return found;
end $$;
revoke all on function public.sign_out_device(uuid) from public, anon;
grant execute on function public.sign_out_device(uuid) to authenticated;

-- Attachments and logos, each in a folder named after its owner.
insert into storage.buckets (id, name, public, file_size_limit) values ('files', 'files', false, 52428800);
create policy own_files on storage.objects for all to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.session_alive()))
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.session_alive()));
