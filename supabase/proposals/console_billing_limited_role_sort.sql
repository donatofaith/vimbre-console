do $patch$
declare
 definition text := pg_get_functiondef('private.console_stage_one(text,jsonb)'::regprocedure);
 old text := $old$select jsonb_build_object('subscriptions',coalesce((select jsonb_agg(to_jsonb(s) order by s.updated_at desc) from (select id,company_name,plan_name,status,current_period_end,trial_end from public.console_billing_subscriptions order by updated_at desc limit 500) s),'[]'::jsonb),'invoices','[]'::jsonb) into result;$old$;
 replacement text := $new$select jsonb_build_object('subscriptions',coalesce((select jsonb_agg((to_jsonb(s)-'updated_at') order by s.updated_at desc,s.id) from (select id,company_name,plan_name,status,current_period_end,trial_end,updated_at from public.console_billing_subscriptions order by updated_at desc,id limit 500) s),'[]'::jsonb),'invoices','[]'::jsonb) into result;$new$;
begin
 if strpos(definition,old)=0 then
  raise exception 'Console Billing query changed since review';
 end if;
 execute replace(definition,old,replacement);
end
$patch$;
