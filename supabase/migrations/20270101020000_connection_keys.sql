-- Keys for outside services (smart home and others). They go in and are used by server functions;
-- no browser, signed in or not, can read one back.
create table private.connection_keys (
  owner uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  secret text not null check (length(secret) between 1 and 8000),
  updated_at timestamptz not null default now(),
  primary key (owner, name)
);
alter table private.connection_keys enable row level security;
revoke all on private.connection_keys from public, anon, authenticated;

create function public.get_connection_key(owner uuid, which text) returns text
language sql stable security definer set search_path = '' as $$
  select k.secret from private.connection_keys k where k.owner = $1 and k.name = $2
$$;
-- A null value forgets the key.
create function public.set_connection_key(owner uuid, which text, value text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if $3 is null then
    delete from private.connection_keys k where k.owner = $1 and k.name = $2;
  else
    insert into private.connection_keys as k (owner, name, secret) values ($1, $2, $3)
    on conflict on constraint connection_keys_pkey do update set secret = excluded.secret, updated_at = now();
  end if;
end $$;
revoke all on function public.get_connection_key(uuid, text) from public, anon, authenticated;
revoke all on function public.set_connection_key(uuid, text, text) from public, anon, authenticated;
grant execute on function public.get_connection_key(uuid, text) to service_role;
grant execute on function public.set_connection_key(uuid, text, text) to service_role;
