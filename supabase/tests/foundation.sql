begin;
do $$declare u uuid:=gen_random_uuid();f uuid:=gen_random_uuid();s uuid:=gen_random_uuid();begin
 insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)values(u,'console-fixture@example.invalid',now(),'{"company_name":"Console test","full_name":"Console fixture","role":"owner"}');
 perform set_config('test.console_user',u::text,true);perform set_config('test.console_factor',f::text,true);perform set_config('test.console_session',s::text,true);
 insert into auth.mfa_factors(id,user_id,factor_type,status,secret,created_at,updated_at)values(f,u,'totp','verified','fixture only',now(),now());
 insert into auth.sessions(id,user_id,created_at,updated_at,factor_id,aal)values(s,u,now(),now(),f,'aal2');
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'aal','aal2','session_id',s)::text,true);
end $$;
set local role authenticated;
do $$declare r jsonb;begin
 r:=public.console_request('today');if r->>'code'<>'access_denied' then raise exception 'Customer metadata granted staff';end if;
 begin perform private.console_accounts('people','',0);raise exception 'Projection public';exception when insufficient_privilege then null;end;
 begin select 1 from public.staff_members;raise exception 'Customer staff read';exception when insufficient_privilege then null;end;
end $$;
reset role;
insert into public.staff_members(user_id,full_name,role)values(current_setting('test.console_user')::uuid,'Fixture staff','owner');
do $$declare r text;p text;j jsonb;allowed boolean;begin
 foreach r in array array['owner','finance','support','customer_success','growth','engineering']loop
  update public.staff_members set role=r where user_id=current_setting('test.console_user')::uuid;
  foreach p in array array['today','companies','people','activity']loop
   allowed:=(r='owner' or p in ('today','companies') or (p='people' and r in ('support','customer_success','engineering')));
   j:=public.console_request(p);
   if allowed and not(j->>'ok')::boolean then raise exception 'Role % denied %: %',r,p,j;end if;
   if not allowed and j->>'code'<>'access_denied' then raise exception 'Role % bypassed %',r,p;end if;
   if j::text~*'role_description|reason|details|prompt|password|secret|refresh_token' then raise exception 'Forbidden content field';end if;
  end loop;
 end loop;
 update public.staff_members set role='owner' where user_id=current_setting('test.console_user')::uuid;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.console_user'),'aal','aal1','session_id',current_setting('test.console_session'))::text,true);
 if public.console_request('today')->>'code'<>'mfa_required' then raise exception 'MFA bypass';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.console_user'),'aal','aal2','session_id',current_setting('test.console_session'))::text,true);
 update public.staff_members set active=false where user_id=current_setting('test.console_user')::uuid;
 if public.console_request('today')->>'code'<>'access_denied' then raise exception 'Suspended staff bypass';end if;
 update public.staff_members set active=true where user_id=current_setting('test.console_user')::uuid;
 update public.staff_console_sessions set last_activity_at=now()-interval '119 minutes' where session_id=current_setting('test.console_session')::uuid;
 if public.console_request('self')->>'ok'<>'true' then raise exception 'Active two-hour session expired early';end if;
 update public.staff_console_sessions set last_activity_at=now()-interval '121 minutes' where session_id=current_setting('test.console_session')::uuid;
 if public.console_request('self')->>'code'<>'session_expired' then raise exception 'Idle bypass';end if;
 update public.staff_console_sessions set last_activity_at=now() where session_id=current_setting('test.console_session')::uuid;
 if public.console_request('self')->>'code'<>'session_expired' then raise exception 'Revoked session reused';end if;
 if not exists(select 1 from public.staff_activity_log where outcome='denied')then raise exception 'Denied attempts not logged';end if;
 begin update public.staff_activity_log set action='fake';raise exception 'Audit mutable';exception when insufficient_privilege then null;end;
 begin delete from public.staff_activity_log;raise exception 'Audit deletable';exception when insufficient_privilege then null;end;
end $$;
set local role console_backend;
do $$declare t text;affected integer;begin
 foreach t in array array['decisions','actions','role_items','captures','capture_items','responsibility_notes']loop
  if has_table_privilege('console_backend','public.'||t,'SELECT')then raise exception 'Content privilege %',t;end if;
 end loop;
 begin update public.staff_members set role='owner';get diagnostics affected = row_count;if affected<>0 then raise exception 'Runtime can grant roles';end if;exception when insufficient_privilege then null;end;
end $$;
reset role;
select 'Console roles, MFA, sessions, audit and content isolation passed' as result;
rollback;
