-- Correct only unread broadcasts whose author used explicit personalisation tokens.
-- Preserve viewed messages, delivery status, historical send times and other content.
-- Reuse the recipient's current display name; use the original broadcast/company scope.
WITH repaired AS (
 SELECT n.id AS notice_id,
   replace(replace(b.title,'{first_name}',coalesce(nullif(split_part(btrim(mp.display_name),' ',1),''),nullif(split_part(btrim(p.full_name),' ',1),''),'there')),
     '{company_name}',c.name) AS personalised_title,
   replace(replace(b.body,'{first_name}',coalesce(nullif(split_part(btrim(mp.display_name),' ',1),''),nullif(split_part(btrim(p.full_name),' ',1),''),'there')),
     '{company_name}',c.name) AS personalised_body
 FROM private.console_user_notifications n
 JOIN public.console_broadcasts b ON b.id=n.source_id
 JOIN public.profiles p ON p.id=n.recipient_id
 LEFT JOIN private.member_profiles mp ON mp.user_id=p.id
 JOIN public.companies c ON c.id=n.company_id
 WHERE n.kind='broadcast' AND n.read_at IS NULL
  AND (b.title LIKE '%{first_name}%' OR b.title LIKE '%{company_name}%'
   OR b.body LIKE '%{first_name}%' OR b.body LIKE '%{company_name}%')
)
UPDATE private.console_user_notifications n
SET title=repaired.personalised_title,body=repaired.personalised_body
FROM repaired
WHERE n.id=repaired.notice_id AND n.read_at IS NULL
 AND (n.title IS DISTINCT FROM repaired.personalised_title OR n.body IS DISTINCT FROM repaired.personalised_body);
