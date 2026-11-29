-- Issue #113 integration checks. All fixtures are rolled back.
begin;

create temp table issue_113_results (
  test_name text primary key,
  passed boolean not null,
  detail text
);
grant insert, select on issue_113_results to authenticated, service_role;

insert into auth.users (id,aud,role,email,created_at,updated_at,raw_app_meta_data,raw_user_meta_data) values
('11111111-1111-4111-8111-111111111111','authenticated','authenticated','ti-113@rls.invalid',now(),now(),'{}','{}'),
('22222222-2222-4222-8222-222222222222','authenticated','authenticated','member-113@rls.invalid',now(),now(),'{}','{}'),
('33333333-3333-4333-8333-333333333333','authenticated','authenticated','other-113@rls.invalid',now(),now(),'{}','{}');

update public.profiles set role = 'ti' where id = '11111111-1111-4111-8111-111111111111';
update public.profiles set is_active = false where id = '33333333-3333-4333-8333-333333333333';

insert into public.conversations (id, kind, name, created_by_profile_id, status)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','group','Issue 113 test',
        '11111111-1111-4111-8111-111111111111','active');

insert into public.memberships (conversation_id, profile_id, added_by_profile_id, joined_at)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        '22222222-2222-4222-8222-222222222222',
        '11111111-1111-4111-8111-111111111111',
        now() - interval '2 hours');

insert into public.messages (id, conversation_id, sender_profile_id, body, created_at)
values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        '22222222-2222-4222-8222-222222222222',
        'message from first membership period', now() - interval '1 hour');

insert into public.attachments (id, message_id, storage_reference, original_filename, mime_type, size_bytes)
values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        'issue-113/test.pdf','test.pdf','application/pdf',100);

-- A direct-conversation read remains governed by its existing current-membership
-- policy; the group re-entry timestamp boundary must not change that behavior.
insert into public.conversations (
  id, kind, created_by_profile_id, direct_user_a_id, direct_user_b_id
) values (
  '66666666-6666-4666-8666-666666666666',
  'direct',
  '11111111-1111-4111-8111-111111111111',
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222'
);
insert into public.memberships (conversation_id, profile_id, added_by_profile_id, joined_at)
values
('66666666-6666-4666-8666-666666666666','11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111',now()),
('66666666-6666-4666-8666-666666666666','22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111',now());
insert into public.messages (id, conversation_id, sender_profile_id, body, created_at)
values (
  '77777777-7777-4777-8777-777777777777',
  '66666666-6666-4666-8666-666666666666',
  '22222222-2222-4222-8222-222222222222',
  'direct message existing policy',
  now() - interval '1 hour'
);

-- Exercise removal first, then verify that access is revoked before re-entry.
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
select public.remove_group_member_with_audit(
  '11111111-1111-4111-8111-111111111111',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '22222222-2222-4222-8222-222222222222'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select set_config('request.jwt.claim.role','authenticated',true);
insert into issue_113_results
select 'removed_member_cannot_read_previous_messages', count(*) = 0,
       'ended membership immediately removes message access'
  from public.messages
 where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
insert into issue_113_results
select 'removed_member_cannot_read_previous_attachment', count(*) = 0,
       'ended membership immediately removes attachment metadata access'
  from public.attachments
 where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

reset role;
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
select public.add_group_member_with_audit(
  '11111111-1111-4111-8111-111111111111',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '22222222-2222-4222-8222-222222222222'
);
insert into issue_113_results
select 'audit_events_atomic_path', count(*) = 2,
       'one member_added and one member_removed event'
  from public.privileged_action_audit
 where resource_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
   and event_type in ('group.member_added','group.member_removed');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select set_config('request.jwt.claim.role','authenticated',true);

insert into issue_113_results
select 'rejoined_member_cannot_read_previous_messages', count(*) = 0,
       'new membership period does not restore earlier message access'
  from public.messages
 where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

insert into issue_113_results
select 'rejoined_member_cannot_read_previous_attachment', count(*) = 0,
       'attachment metadata follows the message membership boundary'
  from public.attachments
 where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

insert into public.messages (conversation_id, sender_profile_id, body)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        '22222222-2222-4222-8222-222222222222',
        'message after rejoining');

insert into issue_113_results
select 'rejoined_member_can_read_new_messages', count(*) = 1,
       'current membership grants access from its joined_at timestamp'
  from public.messages
 where conversation_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
   and body = 'message after rejoining';

insert into issue_113_results
select 'direct_conversation_read_policy_preserved', count(*) = 1,
       'direct conversation access does not use the group re-entry boundary'
  from public.messages
 where id = '77777777-7777-4777-8777-777777777777';

do $$
begin
  begin
    insert into public.memberships (conversation_id, profile_id, added_by_profile_id)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            '33333333-3333-4333-8333-333333333333',
            (select auth.uid()));
    insert into issue_113_results values ('user_cannot_add_group_member', false, 'insert unexpectedly succeeded');
  exception when insufficient_privilege then
    insert into issue_113_results values ('user_cannot_add_group_member', true, 'RLS rejected user membership insertion');
  end;
end $$;

update public.memberships
   set ended_at = now(),
       ended_by_profile_id = (select auth.uid())
 where conversation_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
   and profile_id = (select auth.uid())
   and ended_at is null;

insert into issue_113_results
select 'user_cannot_leave_group', count(*) = 1,
       'ordinary user cannot close own membership'
  from public.memberships
 where conversation_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
   and profile_id = (select auth.uid())
   and ended_at is null;

reset role;

set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
do $inactive_account$
begin
  begin
    perform public.add_group_member_with_audit(
      '11111111-1111-4111-8111-111111111111',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      '33333333-3333-4333-8333-333333333333'
    );
    insert into issue_113_results values ('inactive_account_rejected', false, 'inactive account unexpectedly added');
  exception when invalid_parameter_value then
    insert into issue_113_results values ('inactive_account_rejected', true, 'database rejected inactive account');
  end;
end;
$inactive_account$;
reset role;

select test_name, passed, detail from issue_113_results order by test_name;
select case when bool_and(passed) then 'PASS' else 'FAIL' end as issue_113_result
  from issue_113_results;
select 1 / case
  when count(*) = 10 and bool_and(passed) then 1
  else 0
end as assertions_passed
from issue_113_results;

rollback;
