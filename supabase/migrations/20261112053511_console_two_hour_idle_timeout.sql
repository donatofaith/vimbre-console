-- Keep Console and Support session guards aligned with the two-hour browser idle timer.
-- Preserve the existing function ownership, security mode, grants, and business logic.
do $$
declare
  target regprocedure;
  definition text;
begin
  foreach target in array array[
    'private.console_request(text,text,integer)'::regprocedure,
    'private.console_stage_one(text,jsonb)'::regprocedure
  ] loop
    definition := pg_get_functiondef(target);
    if (length(definition) - length(replace(definition, '30 minutes', ''))) / length('30 minutes') <> 1 then
      raise exception 'Expected exactly one 30-minute idle check in %', target;
    end if;
    execute replace(definition, '30 minutes', '2 hours');
  end loop;
end $$;
