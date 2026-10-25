create table private.console_custom_roles(id uuid primary key default gen_random_uuid(),name text not null unique check(length(btrim(name))between 1 and 80),base_role text not null check(base_role in('finance','support','customer_success','growth','engineering')),pages text[] not null check(cardinality(pages)between 1 and 20),version integer not null default 1,created_by uuid not null references public.staff_members(user_id),updated_at timestamptz not null default now());
create table private.console_custom_assignments(user_id uuid primary key references public.staff_members(user_id),role_id uuid not null references private.console_custom_roles(id));
alter table private.console_custom_roles enable row level security;alter table private.console_custom_assignments enable row level security;
revoke all on private.console_custom_roles,private.console_custom_assignments from public,anon,authenticated,service_role,console_backend;
create function private.console_custom_allows(p_user uuid,p_page text)returns boolean language sql stable security definer set search_path=''as $$select not exists(select 1 from private.console_custom_assignments where user_id=p_user)or exists(select 1 from private.console_custom_assignments a join private.console_custom_roles r on r.id=a.role_id join public.staff_members s on s.user_id=a.user_id and s.active and s.role=r.base_role where a.user_id=p_user and p_page=any(r.pages))$$;
revoke all on function private.console_custom_allows(uuid,text)from public,anon,authenticated,service_role;
grant execute on function private.console_custom_allows(uuid,text)to console_backend;
create function private.console_custom_gate(p_page text)returns jsonb language plpgsql security definer set search_path=''as $$declare gate jsonb;begin gate:=private.console_request('self','',0);if not coalesce((gate->>'ok')::boolean,false)then return gate;end if;if not private.console_custom_allows(auth.uid(),p_page)then insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'custom_role_access','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;return gate;end $$;
revoke all on function private.console_custom_gate(text)from public,anon,service_role;
grant execute on function private.console_custom_gate(text)to authenticated,console_backend;
create function private.console_custom_attention()returns jsonb language sql security definer set search_path=''as $$select coalesce(jsonb_agg(x),'[]'::jsonb)from jsonb_array_elements(private.console_attention())x where private.console_custom_allows(auth.uid(),case when x->>'kind'in('quiet','seats','trial')then 'health'when x->>'kind'in('payment','payment_failed')then 'billing'when x->>'kind'in('ticket','first_reply')then 'support'else 'ai_costs'end)$$;
revoke all on function private.console_custom_attention()from public,anon,authenticated,service_role,console_backend;
create function private.console_custom_role_reset()returns trigger language plpgsql security definer set search_path=''as $$begin if new.role is distinct from old.role then delete from private.console_custom_assignments where user_id=new.user_id;end if;return new;end $$;
revoke all on function private.console_custom_role_reset()from public,anon,authenticated,service_role,console_backend;
create trigger console_custom_role_reset after update of role on public.staff_members for each row execute function private.console_custom_role_reset();
create function private.console_custom_roles(p_action text,p_payload jsonb default '{}')returns jsonb language plpgsql security definer set search_path=''as $$
declare gate jsonb;result jsonb;r private.console_custom_roles;target uuid;allowed text[];base text;
begin
 gate:=private.console_request('self','',0);if not coalesce((gate->>'ok')::boolean,false)then return gate;end if;
 if not exists(select 1 from public.staff_members where user_id=auth.uid()and active and role='owner')then insert into public.staff_activity_log(staff_user_id,action,outcome)values(auth.uid(),'custom_roles','denied');return jsonb_build_object('ok',false,'code','access_denied');end if;
 if p_action='list'then
  result:=jsonb_build_object('roles',coalesce((select jsonb_agg(to_jsonb(x)-'created_by'order by name)from private.console_custom_roles x),'[]'::jsonb),'assignments',coalesce((select jsonb_agg(to_jsonb(x))from private.console_custom_assignments x),'[]'::jsonb),'templates',coalesce((select jsonb_agg(to_jsonb(x))from public.staff_permissions x where role<>'owner'),'[]'::jsonb));
 elsif p_action='save'then
  base:=p_payload->>'base_role';allowed:=array(select distinct jsonb_array_elements_text(p_payload->'pages'));
  if not 'today'=any(allowed)or exists(select 1 from unnest(allowed)x where not exists(select 1 from public.staff_permissions where role=base and page=x))then return jsonb_build_object('ok',false,'code','invalid_input');end if;
  if nullif(p_payload->>'id','')is null then insert into private.console_custom_roles(name,base_role,pages,created_by)values(btrim(p_payload->>'name'),base,allowed,auth.uid())returning id into target;
  else target:=(p_payload->>'id')::uuid;update private.console_custom_roles set name=btrim(p_payload->>'name'),pages=allowed,version=version+1,updated_at=now()where id=target and base_role=base and version=(p_payload->>'version')::integer;if not found then return jsonb_build_object('ok',false,'code','conflict');end if;end if;
  result:=jsonb_build_object('id',target);
 elsif p_action in('assign','reset')then
  target:=(p_payload->>'user_id')::uuid;if target=auth.uid()or not exists(select 1 from public.staff_members where user_id=target and active and role<>'owner')then return jsonb_build_object('ok',false,'code','access_denied');end if;
  if p_action='reset'then delete from private.console_custom_assignments where user_id=target;
  else select *into r from private.console_custom_roles where id=(p_payload->>'role_id')::uuid;
   if not found or not exists(select 1 from public.staff_members where user_id=target and role=r.base_role)then return jsonb_build_object('ok',false,'code','invalid_input');end if;
   insert into private.console_custom_assignments(user_id,role_id)values(target,r.id)on conflict(user_id)do update set role_id=excluded.role_id;
  end if;result:=jsonb_build_object('saved',true);
 else return jsonb_build_object('ok',false,'code','invalid_input');end if;
 insert into public.staff_activity_log(staff_user_id,action,outcome,target_type,target_id)values(auth.uid(),'custom_role_'||p_action,'allowed','staff',target);return jsonb_build_object('ok',true,'data',result);
exception when check_violation or not_null_violation or invalid_text_representation or unique_violation then return jsonb_build_object('ok',false,'code','invalid_input');end $$;
revoke all on function private.console_custom_roles(text,jsonb)from public,anon,service_role,console_backend;grant execute on function private.console_custom_roles(text,jsonb)to authenticated;
create function public.console_custom_roles(p_action text,p_payload jsonb default '{}')returns jsonb language sql security invoker set search_path=''as $$select private.console_custom_roles(p_action,p_payload)$$;
revoke all on function public.console_custom_roles(text,jsonb)from public,anon,service_role;grant execute on function public.console_custom_roles(text,jsonb)to authenticated;
