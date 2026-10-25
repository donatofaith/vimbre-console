-- Console Stage 1 delivery. Customer work content remains inaccessible to console_backend.
create table private.console_user_notifications (
 id uuid primary key default gen_random_uuid(),recipient_id uuid not null references auth.users(id) on delete cascade,
 company_id uuid,title text not null,body text not null,link text not null default '/app/my-day',
 kind text not null check(kind in ('support','broadcast')),source_id uuid not null,created_at timestamptz not null default now(),expires_at timestamptz,read_at timestamptz,
 unique(recipient_id,kind,source_id)
);
create index console_notice_recipient_idx on private.console_user_notifications(recipient_id,created_at desc);
alter table private.console_user_notifications enable row level security;
revoke all on private.console_user_notifications from public,anon,authenticated,service_role,console_backend;
create table private.console_mail_queue (
 id uuid primary key default gen_random_uuid(),message_id uuid not null unique references public.console_ticket_messages(id),
 recipient_id uuid not null, ticket_id uuid not null, status text not null default 'pending' check(status in ('pending','sending','accepted','failed')),
 attempts integer not null default 0,lease_until timestamptz,lease_token uuid,created_at timestamptz not null default now(),accepted_at timestamptz
);
alter table private.console_mail_queue enable row level security;
revoke all on private.console_mail_queue from public,anon,authenticated,service_role,console_backend;
alter table public.console_ticket_messages add column request_id uuid;
create unique index console_reply_request_idx on public.console_ticket_messages(sender_staff,request_id) where request_id is not null;
alter table public.console_support_tickets add column tags text[] not null default '{}';
create table public.console_saved_replies(id uuid primary key default gen_random_uuid(),title text not null check(length(title) between 1 and 120),body text not null check(length(body) between 1 and 5000),updated_at timestamptz not null default now());
alter table public.console_saved_replies enable row level security;
revoke all on public.console_saved_replies from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.console_saved_replies to console_backend;
create policy console_saved_backend on public.console_saved_replies for all to console_backend using(true) with check(true);
-- Changes are audit metadata only. No support message body enters this log.
alter table public.staff_activity_log add column target_type text,add column target_id uuid,add column changes jsonb;

create function private.console_reply_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare t public.console_support_tickets;
begin
 if new.sender_kind<>'staff' then return new;end if;
 select * into t from public.console_support_tickets where id=new.ticket_id;
 if t.customer_user_id is null then return new;end if;
 insert into private.console_user_notifications(recipient_id,company_id,title,body,link,kind,source_id)
 values(t.customer_user_id,t.company_id,'Support replied to request #'||t.ticket_number,'Open your request to read the reply.','/app/help?ticket='||t.id,'support',new.id) on conflict do nothing;
 insert into private.console_mail_queue(message_id,recipient_id,ticket_id)values(new.id,t.customer_user_id,t.id)on conflict do nothing;
 return new;
end $$;
revoke all on function private.console_reply_notice() from public,anon,authenticated,service_role,console_backend;
create trigger console_reply_notice after insert on public.console_ticket_messages for each row execute function private.console_reply_notice();

