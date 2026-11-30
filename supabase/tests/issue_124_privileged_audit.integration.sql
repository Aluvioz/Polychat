-- Issue #124: integration checks for privileged audit persistence and database protections.
-- Synthetic Auth/profile fixtures and audit rows are created only inside this transaction.
-- The final ROLLBACK is mandatory; do not remove it or run this script against production.

begin;

create temp table issue124_fixture_ids as
select gen_random_uuid() as ti_id,
       gen_random_uuid() as user_id,
       gen_random_uuid() as inactive_ti_id;

create temp table issue124_results (
  test_name text primary key,
  passed boolean not null,
  detail text
);

create temp table issue124_event_ids (
  event_name text primary key,
  event_id uuid not null
);

grant all on issue124_fixture_ids, issue124_results, issue124_event_ids
  to service_role, authenticated, anon;

insert into auth.users
  (id, aud, role, email, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
select ti_id, 'authenticated', 'authenticated',
       'issue124-ti-' || ti_id::text || '@test.invalid', now(), now(), '{}'::jsonb, '{}'::jsonb
from issue124_fixture_ids
union all
select user_id, 'authenticated', 'authenticated',
       'issue124-user-' || user_id::text || '@test.invalid', now(), now(), '{}'::jsonb, '{}'::jsonb
from issue124_fixture_ids
union all
select inactive_ti_id, 'authenticated', 'authenticated',
       'issue124-inactive-' || inactive_ti_id::text || '@test.invalid', now(), now(), '{}'::jsonb, '{}'::jsonb
from issue124_fixture_ids;

update public.profiles set role = 'ti', is_active = true
where id = (select ti_id from issue124_fixture_ids);
update public.profiles set role = 'user', is_active = true
where id = (select user_id from issue124_fixture_ids);
update public.profiles set role = 'ti', is_active = false
where id = (select inactive_ti_id from issue124_fixture_ids);

insert into issue124_results
select 'rls_enabled', c.relrowsecurity,
       'RLS enabled on public.privileged_action_audit'
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'privileged_action_audit';

insert into issue124_results
select 'client_roles_have_no_table_access',
       not has_table_privilege('anon', 'public.privileged_action_audit', 'SELECT')
       and not has_table_privilege('anon', 'public.privileged_action_audit', 'INSERT')
       and not has_table_privilege('authenticated', 'public.privileged_action_audit', 'SELECT')
       and not has_table_privilege('authenticated', 'public.privileged_action_audit', 'INSERT'),
       'anon and authenticated have no direct read/insert privileges';

insert into issue124_results
select 'service_role_least_privilege',
       has_table_privilege('service_role', 'public.privileged_action_audit', 'SELECT')
       and has_table_privilege('service_role', 'public.privileged_action_audit', 'INSERT')
       and not has_table_privilege('service_role', 'public.privileged_action_audit', 'UPDATE')
       and not has_table_privilege('service_role', 'public.privileged_action_audit', 'DELETE')
       and not has_table_privilege('service_role', 'public.privileged_action_audit', 'TRUNCATE'),
       'service_role can read/insert but cannot update/delete/truncate';

insert into issue124_results
select 'writer_execute_restricted',
       has_function_privilege('service_role',
         'public.write_privileged_audit_event(uuid,text,text,text,text,jsonb)', 'EXECUTE')
       and not has_function_privilege('anon',
         'public.write_privileged_audit_event(uuid,text,text,text,text,jsonb)', 'EXECUTE')
       and not has_function_privilege('authenticated',
         'public.write_privileged_audit_event(uuid,text,text,text,text,jsonb)', 'EXECUTE'),
       'only service_role can execute the privileged audit writer';

set local role service_role;
select set_config('request.jwt.claim.role', 'service_role', true);

insert into issue124_event_ids
select 'admin.login.succeeded',
       public.write_privileged_audit_event(
         (select ti_id from issue124_fixture_ids),
         'admin.login.succeeded',
         'auth_session',
         'issue124-synthetic-login',
         'success',
         '{"channel":"password","password":"must-not-persist","nested":{"access_token":"must-not-persist","safe":"kept"}}'::jsonb
       );

insert into issue124_event_ids
select 'admin.login.failed',
       public.write_privileged_audit_event(
         null,
         'admin.login.failed',
         'auth_session',
         'issue124-synthetic-failed-login',
         'failure',
         '{"reason":"invalid_credentials"}'::jsonb
       );

insert into issue124_results
select 'successful_ti_login_event_persisted',
       count(*) = 1,
       'writer persisted admin.login.succeeded for an active TI actor'
from public.privileged_action_audit
where id = (select event_id from issue124_event_ids where event_name = 'admin.login.succeeded')
  and actor_profile_id = (select ti_id from issue124_fixture_ids)
  and event_type = 'admin.login.succeeded'
  and outcome = 'success';

insert into issue124_results
select 'failed_ti_login_event_persisted_without_actor',
       count(*) = 1,
       'writer accepted admin.login.failed with null actor'
from public.privileged_action_audit
where id = (select event_id from issue124_event_ids where event_name = 'admin.login.failed')
  and actor_profile_id is null
  and event_type = 'admin.login.failed'
  and outcome = 'failure';

insert into issue124_results
select 'metadata_secrets_removed_recursively',
       metadata = '{"channel":"password","nested":{"safe":"kept"}}'::jsonb,
       'password and nested access_token keys removed by SQL sanitizer'
from public.privileged_action_audit
where id = (select event_id from issue124_event_ids where event_name = 'admin.login.succeeded');

do $$
begin
  begin
    perform public.write_privileged_audit_event(
      (select user_id from issue124_fixture_ids),
      'sensitive.change', 'profile', 'issue124-user-actor', 'success', '{}'::jsonb
    );
    insert into issue124_results
      values ('ordinary_user_actor_rejected', false, 'writer unexpectedly accepted ordinary user actor');
  exception when insufficient_privilege then
    insert into issue124_results
      values ('ordinary_user_actor_rejected', true, 'writer rejected ordinary user actor');
  end;

  begin
    perform public.write_privileged_audit_event(
      (select inactive_ti_id from issue124_fixture_ids),
      'sensitive.change', 'profile', 'issue124-inactive-actor', 'success', '{}'::jsonb
    );
    insert into issue124_results
      values ('inactive_ti_actor_rejected', false, 'writer unexpectedly accepted inactive TI actor');
  exception when insufficient_privilege then
    insert into issue124_results
      values ('inactive_ti_actor_rejected', true, 'writer rejected inactive TI actor');
  end;
end $$;

reset role;

do $$
declare
  v_id uuid;
begin
  select event_id into v_id
  from issue124_event_ids
  where event_name = 'admin.login.succeeded';

  begin
    update public.privileged_action_audit
       set outcome = 'denied'
     where id = v_id;
    insert into issue124_results
      values ('append_only_update_rejected', false, 'UPDATE unexpectedly succeeded');
  exception when sqlstate '55000' then
    insert into issue124_results
      values ('append_only_update_rejected', true, 'append-only trigger rejected UPDATE');
  end;

  begin
    delete from public.privileged_action_audit where id = v_id;
    insert into issue124_results
      values ('append_only_delete_rejected', false, 'DELETE unexpectedly succeeded');
  exception when sqlstate '55000' then
    insert into issue124_results
      values ('append_only_delete_rejected', true, 'append-only trigger rejected DELETE');
  end;
end $$;

insert into issue124_results
select 'no_public_policies',
       not exists (
         select 1 from pg_policies
         where schemaname = 'public' and tablename = 'privileged_action_audit'
       ),
       'no public policies on privileged audit table';

select test_name, passed, detail
from issue124_results
order by test_name;

select count(*) as checks, bool_and(passed) as all_passed
from issue124_results;

do $$
begin
  if (select count(*) from issue124_results) <> 12
     or exists (select 1 from issue124_results where not passed) then
    raise exception 'Issue #124 integration assertions failed';
  end if;
end $$;

rollback;
