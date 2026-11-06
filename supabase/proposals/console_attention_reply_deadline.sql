do $migration$
declare
  definition text := pg_get_functiondef('private.console_attention(text)'::regprocedure);
  old_select text := 'select ticket_number,company_name from public.console_support_tickets where first_reply_at';
  new_select text := 'select ticket_number,company_name,created_at from public.console_support_tickets where first_reply_at';
  old_detail text := $old$item.company_name||'. First reply target nearly reached'$old$;
  new_detail text := $new$item.company_name||case
    when item.created_at <= now()-make_interval(hours=>cfg.first_reply_hours)
      then '. First reply overdue'
    else '. First reply due soon'
  end$new$;
begin
  if strpos(definition,old_select)=0 or strpos(definition,old_detail)=0 then
    raise exception 'Console attention rule changed since review';
  end if;
  execute replace(replace(definition,old_select,new_select),old_detail,new_detail);
end
$migration$;
