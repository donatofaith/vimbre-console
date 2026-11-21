-- Use the name selected and previewed at send time for the email copy as well.
create or replace function public.console_marketing_mail_service(
 p_action text,p_hash text,p_id uuid default null,p_lease uuid default null,p_status text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare q private.console_marketing_email_queue; rec record;
begin
 if auth.jwt()->>'role' is distinct from 'service_role'
  or p_hash !~ '^[a-f0-9]{64}$'
  or not exists(select 1 from private.task_delivery_config where singleton and token_hash=p_hash)
  then raise insufficient_privilege;end if;
 if p_action='claim' then
  update private.console_marketing_email_queue set status='failed',updated_at=now()
   where status='sending' and lease_until<now();
  for q in select * from private.console_marketing_email_queue
    where status='pending' order by created_at for update skip locked limit 15 loop
    select p.email,coalesce(nullif(btrim(r.first_name),''),'there') first_name,
      c.name company_name,b.title,b.body,b.link,pref.unsubscribe_token
    into rec
    from public.profiles p join public.companies c on c.id=p.company_id
    join public.console_broadcasts b on b.id=q.broadcast_id
    join private.console_broadcast_recipients r on r.broadcast_id=q.broadcast_id and r.recipient_id=q.recipient_id
    join private.console_contact_preferences pref on pref.user_id=p.id
    join auth.users a on a.id=p.id
    where p.id=q.recipient_id and p.active and pref.email_consent='subscribed'
      and a.email_confirmed_at is not null and (a.banned_until is null or a.banned_until<now())
      and b.email_enabled and b.status='sent' and b.sent_at is not null
      and (b.expires_at is null or b.expires_at>now())
      and exists(select 1 from public.staff_members s where s.user_id=coalesce(b.confirmed_by,b.created_by) and s.active and s.role='owner');
    if not found then
      update private.console_marketing_email_queue set status='suppressed',updated_at=now() where id=q.id;
      continue;
    end if;
    update private.console_marketing_email_queue set status='sending',updated_at=now(),attempts=attempts+1,
      lease_token=gen_random_uuid(),lease_until=now()+interval '3 minutes'
      where id=q.id returning * into q;
    return jsonb_build_object('id',q.id,'lease',q.lease_token,'email',rec.email,
       'first_name',rec.first_name,'company_name',rec.company_name,
       'title',replace(replace(rec.title,'{first_name}',rec.first_name),'{company_name}',rec.company_name),
       'body',replace(replace(rec.body,'{first_name}',rec.first_name),'{company_name}',rec.company_name),
       'link',rec.link,'unsubscribe_token',rec.unsubscribe_token);
  end loop;
  return null;
 elsif p_action='finish' and p_status in ('accepted','failed') then
  update private.console_marketing_email_queue set status=p_status,updated_at=now(),
   accepted_at=case when p_status='accepted' then now() end,lease_until=null,lease_token=null
   where id=p_id and lease_token=p_lease and status='sending';
  return jsonb_build_object('ok',found);
 end if;
 raise exception 'Invalid marketing mail action';
end $$;
revoke all on function public.console_marketing_mail_service(text,text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.console_marketing_mail_service(text,text,uuid,uuid,text) to service_role;
