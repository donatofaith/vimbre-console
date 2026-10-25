create function private.console_customer_notices(p_action text,p_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();out jsonb;
begin
 if u is null or not exists(select 1 from public.profiles where id=u and active) then return jsonb_build_object('ok',false,'code','access_denied');end if;
 if p_action='read' then update private.console_user_notifications set read_at=coalesce(read_at,now()) where id=p_id and recipient_id=u;return jsonb_build_object('ok',true);end if;
 if p_action<>'list' then return jsonb_build_object('ok',false,'code','invalid_input');end if;
 select jsonb_build_object('ok',true,'data',jsonb_build_object('unread',count(*) filter(where read_at is null),'items',coalesce(jsonb_agg(to_jsonb(x) order by created_at desc),'[]'))) into out
 from(select id,title,body,link,kind,created_at,read_at from private.console_user_notifications where recipient_id=u and (expires_at is null or expires_at>now()) and (company_id is null or company_id=(select company_id from public.profiles where id=u)) order by created_at desc limit 100)x;
 return out;
end $$;
revoke all on function private.console_customer_notices(text,uuid) from public,anon,service_role;
grant execute on function private.console_customer_notices(text,uuid) to authenticated;
create function public.console_customer_notices(p_action text,p_id uuid default null) returns jsonb language sql security invoker set search_path='' as $$select private.console_customer_notices(p_action,p_id)$$;
revoke all on function public.console_customer_notices(text,uuid) from public,anon,service_role;
grant execute on function public.console_customer_notices(text,uuid) to authenticated;

