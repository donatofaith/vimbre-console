-- Read only, explicitly projected customer account metadata for the Console Users page.
-- The existing Console request guard remains the first authorization and audit step.
create function private.console_people_workspace(
 p_search text default '',
 p_activity text default 'all',
 p_role text default '',
 p_company uuid default null,
 p_sort text default 'joined',
 p_desc boolean default true,
 p_page integer default 0
) returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
 gate jsonb;
 result jsonb;
 search_text text:=coalesce(p_search,'');
 descending boolean:=coalesce(p_desc,true);
begin
 gate:=private.console_request('people',p_search,p_page);
 if not coalesce((gate->>'ok')::boolean,false) then return gate; end if;

 if p_sort is null or p_sort not in ('joined','full_name','company','role','last_sign_in_at')
   or p_activity is null or p_activity not in ('all','active','quiet','never')
   or p_role is null or p_role not in ('','hr_admin','manager','employee')
   or p_page is null or p_page not between 0 and 10000
   or length(search_text)>80 then
  return jsonb_build_object('ok',false,'code','invalid_input');
 end if;

 with people as (
  select p.id,p.full_name,p.email,p.role,c.name as company,p.company_id,p.active,
   u.last_sign_in_at,p.created_at,
   case when u.last_sign_in_at is null then 'never'
        when u.last_sign_in_at>=now()-interval '14 days' then 'active'
        else 'quiet' end as activity
  from public.profiles p
  left join public.companies c on c.id=p.company_id
  left join auth.users u on u.id=p.id
  where (search_text='' or coalesce(p.full_name,'') ilike '%'||search_text||'%' or coalesce(p.email,'') ilike '%'||search_text||'%')
   and (p_role='' or p.role=p_role)
   and (p_company is null or p.company_id=p_company)
 ),
 matching_people as (
  select * from people where p_activity='all' or activity=p_activity
 ),
 page_rows as (
  select matching_people.*,
   row_number() over(order by
    case when p_sort='joined' and descending then created_at end desc,
    case when p_sort='joined' and not descending then created_at end asc,
    case when p_sort='full_name' and descending then coalesce(full_name,'') end desc,
    case when p_sort='full_name' and not descending then coalesce(full_name,'') end asc,
    case when p_sort='company' and descending then coalesce(company,'') end desc,
    case when p_sort='company' and not descending then coalesce(company,'') end asc,
    case when p_sort='role' and descending then coalesce(role,'') end desc,
    case when p_sort='role' and not descending then coalesce(role,'') end asc,
    case when p_sort='last_sign_in_at' and descending then last_sign_in_at end desc nulls last,
    case when p_sort='last_sign_in_at' and not descending then last_sign_in_at end asc nulls last,
    id
   ) ordinal
  from matching_people
 )
 )
 select jsonb_build_object(
  'rows',coalesce((select jsonb_agg(jsonb_build_object(
   'id',id,'full_name',full_name,'email',email,'role',role,'company',company,
   'company_id',company_id,'active',active,'last_sign_in_at',last_sign_in_at
  ) order by ordinal) from page_rows where ordinal>p_page*25 and ordinal<=p_page*25+25),'[]'::jsonb),
  'matching',(select count(*) from matching_people),
  'total_people',(select count(*) from public.profiles),
  'total_companies',(select count(distinct company_id) from public.profiles where company_id is not null),
  'roles',coalesce((select jsonb_agg(jsonb_build_object('role',role,'count',count) order by role) from (select p.role,count(*)::integer count from public.profiles p group by p.role) role_counts),'[]'::jsonb),
  'activity',(select jsonb_build_object(
   'all',count(*),
   'active',count(*) filter(where activity='active'),
   'quiet',count(*) filter(where activity='quiet'),
   'never',count(*) filter(where activity='never')
  ) from people),
  'companies',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name,c.id)
   from public.companies c where exists(select 1 from public.profiles p where p.company_id=c.id)),'[]'::jsonb)
 ) into result;

 return jsonb_build_object('ok',true,'data',result);
end
$$;

revoke all on function private.console_people_workspace(text,text,text,uuid,text,boolean,integer)
 from public,anon,service_role,console_backend;
grant execute on function private.console_people_workspace(text,text,text,uuid,text,boolean,integer)
 to authenticated;

create function public.console_people_workspace(
 p_search text default '',
 p_activity text default 'all',
 p_role text default '',
 p_company uuid default null,
 p_sort text default 'joined',
 p_desc boolean default true,
 p_page integer default 0
) returns jsonb
language sql
security invoker
set search_path=''
as $$
 select private.console_people_workspace(p_search,p_activity,p_role,p_company,p_sort,p_desc,p_page)
$$;

revoke all on function public.console_people_workspace(text,text,text,uuid,text,boolean,integer)
 from public,anon,service_role;
grant execute on function public.console_people_workspace(text,text,text,uuid,text,boolean,integer)
 to authenticated;
