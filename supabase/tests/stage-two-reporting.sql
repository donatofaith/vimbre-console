begin;
do $$declare u uuid:=gen_random_uuid();f uuid:=gen_random_uuid();sid uuid:=gen_random_uuid();r jsonb;p text;
begin
 insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)values(u,u||'@example.invalid',now(),'{"company_name":"Reporting rollback fixture","full_name":"Fixture Owner"}');
 insert into auth.mfa_factors(id,user_id,factor_type,status,secret,created_at,updated_at)values(f,u,'totp','verified','fixture only',now(),now());
 insert into auth.sessions(id,user_id,created_at,updated_at,factor_id,aal)values(sid,u,now(),now(),f,'aal2');
 insert into public.staff_members(user_id,full_name,role)values(u,'Fixture Owner','owner');
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'aal','aal2','session_id',sid)::text,true);
 foreach p in array array['money','health','ai_costs','forecast','reporting_settings','attention']loop
  r:=public.console_reports(p);if not coalesce((r->>'ok')::boolean,false)then raise exception 'Owner report failed: % %',p,r;end if;
 end loop;
 if not exists(select 1 from private.console_daily_runs where day=(now()at time zone 'UTC')::date)then raise exception 'Snapshot missing';end if;
 r:=public.console_today();if not coalesce((r->>'ok')::boolean,false)then raise exception 'Today failed %',r;end if;
 update public.staff_members set role='finance'where user_id=u;
 if public.console_reports('health')->>'code'<>'access_denied'or public.console_reports('reporting_settings')->>'code'<>'access_denied'then raise exception 'Finance privacy bypass';end if;
 r:=public.console_reports('money');if not coalesce((r->>'ok')::boolean,false)then raise exception 'Finance money failed %',r;end if;
 update public.staff_members set role='support'where user_id=u;
 if public.console_reports('money')->>'code'<>'access_denied'or public.console_reports('ai_costs')->>'code'<>'access_denied'then raise exception 'Support privacy bypass';end if;
 update public.staff_members set role='growth'where user_id=u;
 if public.console_reports('money')->>'code'<>'access_denied'then raise exception 'Growth finance bypass';end if;
 r:=public.console_reports('health');if not coalesce((r->>'ok')::boolean,false)then raise exception 'Growth health failed %',r;end if;
 if exists(select 1 from jsonb_array_elements(r#>'{data,rows}')x where x ?| array['gbp_mrr','gbp_paying','prompt','title','body','reason','notes'])then raise exception 'Health field privacy bypass';end if;
 if has_table_privilege('console_backend','public.actions','SELECT')or has_table_privilege('authenticated','private.console_company_daily','SELECT')or has_function_privilege('anon','public.console_reports(text,jsonb)','EXECUTE')or has_function_privilege('authenticated','public.console_digest_service(text,text,uuid,uuid,text)','EXECUTE')then raise exception 'Unexpected privilege';end if;
end $$;
rollback;
