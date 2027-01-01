-- A sign-in lasts 30 days. After that the password is needed again, whatever the device says.
create or replace function private.session_alive() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s
    where s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = auth.uid()
      and s.created_at > now() - interval '30 days'
  )
$$;

create or replace function public.list_devices()
returns table (id uuid, signed_in timestamptz, last_seen timestamptz, user_agent text, this_one boolean)
language sql stable security definer set search_path = '' as $$
  select s.id, s.created_at, greatest(s.updated_at, s.refreshed_at at time zone 'utc', s.created_at), s.user_agent,
         s.id = (auth.jwt() ->> 'session_id')::uuid
  from auth.sessions s
  where s.user_id = auth.uid() and s.created_at > now() - interval '30 days' and private.session_alive()
  order by 5 desc, 3 desc
$$;
