-- Keep published state separate from drafts. Each release points to an immutable revision.
create table private.console_marketing_releases (
  id bigint generated always as identity primary key,
  revision bigint not null references private.console_marketing_drafts(revision),
  staff_user_id uuid not null references public.staff_members(user_id),
  created_at timestamptz not null default now()
);
alter table private.console_marketing_releases enable row level security;
revoke all on private.console_marketing_releases from public, anon, authenticated, service_role;
grant select, insert on private.console_marketing_releases to console_backend;
grant usage on sequence private.console_marketing_releases_id_seq to console_backend;
create policy console_marketing_release_read on private.console_marketing_releases
  for select to console_backend using (true);
create policy console_marketing_release_append on private.console_marketing_releases
  for insert to console_backend with check (staff_user_id = auth.uid());

-- This read exposes only published configuration, never draft metadata or staff identity.
create function private.website_marketing_release() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select d.configuration
    from private.console_marketing_releases r
    join private.console_marketing_drafts d using (revision)
    order by r.id desc limit 1
  ), '{}'::jsonb)
$$;
alter function private.website_marketing_release() owner to console_backend;

create function public.website_marketing_release() returns jsonb
language sql stable security definer set search_path = ''
as $$select private.website_marketing_release()$$;
alter function public.website_marketing_release() owner to console_backend;
revoke all on function private.website_marketing_release(), public.website_marketing_release()
  from public, anon, authenticated, service_role;
grant execute on function public.website_marketing_release() to service_role;
