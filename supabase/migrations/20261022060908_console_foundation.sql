-- Only narrowly scoped functions run as this role. No customer content grants.
create role console_backend nologin noinherit nobypassrls;
grant console_backend to postgres;
grant usage on schema public,private to console_backend;
create table public.staff_members(user_id uuid primary key references auth.users(id) on delete restrict,full_name text not null check(length(full_name) between 1 and 120),role text not null check(role in ('owner','finance','support','customer_success','growth','engineering')),active boolean not null default true,created_at timestamptz not null default now());
create table public.staff_permissions(role text not null,page text not null,access text not null,primary key(role,page));
create table public.staff_console_sessions(session_id uuid primary key,user_id uuid not null references public.staff_members(user_id),last_activity_at timestamptz not null default now(),revoked boolean not null default false);
create index staff_console_sessions_user_idx on public.staff_console_sessions(user_id);
create table public.staff_request_windows(user_id uuid primary key references auth.users(id) on delete cascade,window_start timestamptz not null default now(),requests integer not null default 1);
create table public.staff_activity_log(id bigint generated always as identity primary key,staff_user_id uuid,action text not null check(length(action)<=80),outcome text not null check(outcome in ('allowed','denied','mfa_required','expired','rate_limited')),created_at timestamptz not null default now());
create index staff_activity_log_time_idx on public.staff_activity_log(created_at desc,id desc);
create index staff_activity_log_user_idx on public.staff_activity_log(staff_user_id);
create function private.console_audit_immutable() returns trigger language plpgsql set search_path='' as $$begin raise exception 'Activity history cannot be changed' using errcode='42501';end $$;
create trigger console_audit_immutable before update or delete on public.staff_activity_log for each row execute function private.console_audit_immutable();
revoke all on function private.console_audit_immutable() from public,anon,authenticated,service_role;
alter table public.staff_members enable row level security;
alter table public.staff_permissions enable row level security;
alter table public.staff_console_sessions enable row level security;
alter table public.staff_request_windows enable row level security;
alter table public.staff_activity_log enable row level security;
revoke all on public.staff_members,public.staff_permissions,public.staff_console_sessions,public.staff_request_windows,public.staff_activity_log from public,anon,authenticated,service_role;
grant select on public.staff_members,public.staff_permissions to console_backend;
grant select,insert,update on public.staff_console_sessions,public.staff_request_windows to console_backend;
grant select,insert on public.staff_activity_log to console_backend;
grant usage,select on sequence public.staff_activity_log_id_seq to console_backend;
create policy console_staff_read on public.staff_members for select to console_backend using(true);
create policy console_permission_read on public.staff_permissions for select to console_backend using(true);
create policy console_session_read on public.staff_console_sessions for select to console_backend using(true);
create policy console_session_insert on public.staff_console_sessions for insert to console_backend with check(true);
create policy console_session_update on public.staff_console_sessions for update to console_backend using(true) with check(true);
create policy console_rate_read on public.staff_request_windows for select to console_backend using(true);
create policy console_rate_insert on public.staff_request_windows for insert to console_backend with check(true);
create policy console_rate_update on public.staff_request_windows for update to console_backend using(true) with check(true);
create policy console_log_read on public.staff_activity_log for select to console_backend using(true);
create policy console_log_insert on public.staff_activity_log for insert to console_backend with check(true);

insert into public.staff_permissions select 'owner',p,'full' from unnest(array['today','companies','people','billing','money','investor','support','messages','health','ai_costs','ai_settings','team','activity','settings','system'])p;
insert into public.staff_permissions values
('finance','today','view'),('finance','companies','view'),('finance','billing','full'),('finance','money','full'),('finance','investor','view'),('finance','ai_costs','view'),('finance','settings','finance_inputs'),
('support','today','view'),('support','companies','view'),('support','people','account_help'),('support','billing','plan_status'),('support','support','full'),('support','messages','ticket_person'),('support','system','view'),
('customer_success','today','view'),('customer_success','companies','notes_trial'),('customer_success','people','view'),('customer_success','billing','view'),('customer_success','support','view'),('customer_success','messages','one_company'),('customer_success','health','view'),
('growth','today','view'),('growth','companies','no_billing'),('growth','messages','drafts'),('growth','health','view'),
('engineering','today','view'),('engineering','companies','view'),('engineering','people','view'),('engineering','support','bug_only'),('engineering','health','view'),('engineering','ai_costs','view'),('engineering','ai_settings','full'),('engineering','system','full');

-- Owner's privilege is used only in this reviewed metadata projection.
-- No decisions, tasks, notes, documents, contacts, handovers or AI text are read.
create function private.console_accounts(p_page text,p_search text,p_offset integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if p_page='today' then return jsonb_build_object('companies',(select count(*) from public.companies),'new_companies',(select count(*) from public.companies where created_at>=date_trunc('week',now() at time zone 'UTC') at time zone 'UTC'),'previous_week',(select count(*) from public.companies where created_at>=(date_trunc('week',now() at time zone 'UTC')-interval '1 week') at time zone 'UTC' and created_at<date_trunc('week',now() at time zone 'UTC') at time zone 'UTC'));
 elsif p_page='companies' then
  select coalesce(jsonb_agg(to_jsonb(t)),'[]') into result from(select c.id,c.name,c.created_at,(select count(*) from public.profiles p where p.company_id=c.id and p.active)people from public.companies c where c.name ilike '%'||p_search||'%' order by c.created_at desc,c.id limit 26 offset p_offset)t;return result;
 elsif p_page='people' then
  select coalesce(jsonb_agg(to_jsonb(t)),'[]') into result from(select p.id,p.full_name,p.email,p.role,c.name company,p.active,u.last_sign_in_at from public.profiles p join public.companies c on c.id=p.company_id join auth.users u on u.id=p.id where p.full_name ilike '%'||p_search||'%' or p.email ilike '%'||p_search||'%' order by p.created_at desc,p.id limit 26 offset p_offset)t;return result;
 end if;return null;
end $$;
revoke all on function private.console_accounts(text,text,integer) from public,anon,authenticated,service_role;
grant execute on function private.console_accounts(text,text,integer) to console_backend;

-- Auth schema grants cannot be delegated by the project postgres operator.
-- This non-exposed helper returns only verified-session flags to the runtime role.
create function private.console_identity() returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();sid uuid;valid boolean:=false;recent boolean:=false;
begin
 begin sid:=(auth.jwt()->>'session_id')::uuid;exception when invalid_text_representation then sid:=null;end;
 select exists(select 1 from auth.sessions s join auth.mfa_factors f on f.id=s.factor_id and f.user_id=s.user_id where s.id=sid and s.user_id=uid and (s.not_after is null or s.not_after>now()) and f.status='verified'),exists(select 1 from auth.sessions where id=sid and user_id=uid and created_at>now()-interval '5 minutes') into valid,recent;
 return jsonb_build_object('user_id',uid,'session_id',sid,'aal',auth.jwt()->>'aal','valid',valid,'recent',recent,'confirmed',exists(select 1 from auth.users where id=uid and email_confirmed_at is not null and (banned_until is null or banned_until<now())));
end $$;
revoke all on function private.console_identity() from public,anon,authenticated,service_role;
grant execute on function private.console_identity() to console_backend;

create function private.console_request(p_page text,p_search text,p_page_number integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.staff_members;s public.staff_console_sessions;sid uuid;access_mode text;payload jsonb;identity jsonb:=private.console_identity();uid uuid;permitted jsonb;safe_action text;calls integer;created integer;
begin
 uid:=(identity->>'user_id')::uuid;sid:=(identity->>'session_id')::uuid;
 safe_action:=case when p_page in ('self','touch','today','companies','people','billing','money','investor','support','messages','health','ai_costs','ai_settings','team','activity','settings','system') then p_page else 'unknown' end;
 if uid is null or not(identity->>'confirmed')::boolean then return jsonb_build_object('ok',false,'code','sign_in');end if;
 insert into public.staff_request_windows(user_id) values(uid) on conflict(user_id) do update set requests=case when staff_request_windows.window_start<now()-interval '1 minute' then 1 else staff_request_windows.requests+1 end,window_start=case when staff_request_windows.window_start<now()-interval '1 minute' then now() else staff_request_windows.window_start end returning requests into calls;
 if calls>120 then
  if calls=121 then insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,safe_action,'rate_limited');end if;
  return jsonb_build_object('ok',false,'code','rate_limited');
 end if;
 select * into m from public.staff_members where user_id=uid and active;
 if not found then insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,safe_action,'denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
 if identity->>'aal' is distinct from 'aal2' then insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,safe_action,'mfa_required');return jsonb_build_object('ok',false,'code','mfa_required');end if;
 if sid is null or not(identity->>'valid')::boolean then insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,safe_action,'expired');return jsonb_build_object('ok',false,'code','session_expired');end if;
 insert into public.staff_console_sessions(session_id,user_id)select sid,uid where (identity->>'recent')::boolean on conflict do nothing;
 get diagnostics created = row_count;
 if created=1 then insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,'sign_in','allowed');end if;
 select * into s from public.staff_console_sessions where session_id=sid and user_id=uid for update;
 if not found then return jsonb_build_object('ok',false,'code','session_expired');end if;
 if s.revoked or s.last_activity_at<=now()-interval '30 minutes' then update public.staff_console_sessions set revoked=true where session_id=sid;insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,safe_action,'expired');return jsonb_build_object('ok',false,'code','session_expired');end if;
 if safe_action<>'self' then update public.staff_console_sessions set last_activity_at=now() where session_id=sid;end if;
 if safe_action in ('self','touch')then select jsonb_object_agg(page,access)into permitted from public.staff_permissions where role=m.role;return jsonb_build_object('ok',true,'data',jsonb_build_object('name',m.full_name,'role',m.role,'permissions',permitted));end if;
 select access into access_mode from public.staff_permissions where role=m.role and page=p_page;
 if not found then insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,safe_action,'denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
 if length(coalesce(p_search,''))>80 or p_page_number not between 0 and 10000 or p_page_number is null then return jsonb_build_object('ok',false,'code','invalid_input');end if;
 if p_page in ('today','companies','people')then payload:=private.console_accounts(p_page,coalesce(p_search,''),p_page_number*25);
 elsif p_page='activity' then select coalesce(jsonb_agg(to_jsonb(t)),'[]')into payload from(select l.id,actor.full_name staff,l.action,l.outcome,l.created_at from public.staff_activity_log l left join public.staff_members actor on actor.user_id=l.staff_user_id order by l.id desc limit 26 offset p_page_number*25)t;
 else return jsonb_build_object('ok',false,'code','not_available');end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome)values(uid,safe_action,'allowed');return jsonb_build_object('ok',true,'data',payload);
end $$;
grant create on schema private to console_backend;
alter function private.console_request(text,text,integer)owner to console_backend;
revoke create on schema private from console_backend;
create function public.console_request(p_page text,p_search text default '',p_page_number integer default 0)returns jsonb language sql security invoker set search_path='' as $$select private.console_request(p_page,p_search,p_page_number)$$;
revoke all on function private.console_request(text,text,integer),public.console_request(text,text,integer)from public,anon,service_role;
grant execute on function private.console_request(text,text,integer),public.console_request(text,text,integer)to authenticated;

