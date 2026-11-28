-- Issue #113: group membership mutations and historical access boundaries.
-- Mutations and privileged audit events share one PostgreSQL transaction.
-- Existing direct-conversation membership policies are not modified.

create or replace function private.can_read_message(p_message_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select public.is_active_ti())
    or exists (
      select 1
        from public.messages m
        join public.conversations c on c.id = m.conversation_id
       where m.id = p_message_id
         and private.is_active_profile((select auth.uid()))
         and private.can_read_conversation(m.conversation_id)
         and (
           c.kind = 'direct'
           or exists (
             select 1
               from public.memberships ms
              where ms.conversation_id = m.conversation_id
                and ms.profile_id = (select auth.uid())
                and ms.ended_at is null
                and ms.joined_at <= m.created_at
           )
         )
    );
$$;

create or replace function private.can_read_attachment(p_attachment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select public.is_active_ti())
    or exists (
      select 1
        from public.attachments a
        join public.messages m on m.id = a.message_id
       where a.id = p_attachment_id
         and private.can_read_message(m.id)
    );
$$;

drop policy if exists messages_select_authorized on public.messages;
create policy messages_select_authorized on public.messages
for select to authenticated
using (private.can_read_message(id));

drop policy if exists attachments_select_authorized on public.attachments;
create policy attachments_select_authorized on public.attachments
for select to authenticated
using (private.can_read_attachment(id));

create or replace function public.add_group_member_with_audit(
  p_actor_profile_id uuid,
  p_group_id uuid,
  p_member_profile_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.conversations;
  v_member public.memberships;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Privileged server execution required' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.profiles p
     where p.id = p_actor_profile_id
       and p.role = 'ti'
       and p.is_active = true
  ) then
    raise exception 'An active TI actor is required' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.profiles p
     where p.id = p_member_profile_id
       and p.is_active = true
  ) then
    raise exception 'An active member account is required' using errcode = '22023';
  end if;

  select * into v_group
    from public.conversations c
   where c.id = p_group_id
   for update;

  if not found then
    raise exception 'Group not found' using errcode = 'P0002';
  end if;

  if v_group.kind <> 'group' then
    raise exception 'The resource is not a group' using errcode = 'P0001';
  end if;

  insert into public.memberships (
    conversation_id, profile_id, added_by_profile_id
  ) values (
    p_group_id, p_member_profile_id, p_actor_profile_id
  )
  returning * into v_member;

  perform public.write_privileged_audit_event(
    p_actor_profile_id,
    'group.member_added',
    'group',
    p_group_id::text,
    'success',
    pg_catalog.jsonb_build_object(
      'operation', 'member_add',
      'member_profile_id', p_member_profile_id::text
    )
  );

  return pg_catalog.jsonb_build_object(
    'id', v_member.id,
    'conversation_id', v_member.conversation_id,
    'profile_id', v_member.profile_id,
    'added_by_profile_id', v_member.added_by_profile_id,
    'joined_at', v_member.joined_at,
    'ended_at', v_member.ended_at,
    'ended_by_profile_id', v_member.ended_by_profile_id
  );
end;
$$;

create or replace function public.remove_group_member_with_audit(
  p_actor_profile_id uuid,
  p_group_id uuid,
  p_member_profile_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.conversations;
  v_member public.memberships;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Privileged server execution required' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.profiles p
     where p.id = p_actor_profile_id
       and p.role = 'ti'
       and p.is_active = true
  ) then
    raise exception 'An active TI actor is required' using errcode = '42501';
  end if;

  select * into v_group
    from public.conversations c
   where c.id = p_group_id
   for update;

  if not found then
    raise exception 'Group not found' using errcode = 'P0002';
  end if;

  if v_group.kind <> 'group' then
    raise exception 'The resource is not a group' using errcode = 'P0001';
  end if;

  select * into v_member
    from public.memberships m
   where m.conversation_id = p_group_id
     and m.profile_id = p_member_profile_id
     and m.ended_at is null
   for update;

  if not found then
    raise exception 'Active group membership not found' using errcode = 'P0002';
  end if;

  update public.memberships
     set ended_at = pg_catalog.clock_timestamp(),
         ended_by_profile_id = p_actor_profile_id
   where id = v_member.id
  returning * into v_member;

  perform public.write_privileged_audit_event(
    p_actor_profile_id,
    'group.member_removed',
    'group',
    p_group_id::text,
    'success',
    pg_catalog.jsonb_build_object(
      'operation', 'member_remove',
      'member_profile_id', p_member_profile_id::text
    )
  );

  return pg_catalog.jsonb_build_object(
    'id', v_member.id,
    'conversation_id', v_member.conversation_id,
    'profile_id', v_member.profile_id,
    'added_by_profile_id', v_member.added_by_profile_id,
    'joined_at', v_member.joined_at,
    'ended_at', v_member.ended_at,
    'ended_by_profile_id', v_member.ended_by_profile_id
  );
end;
$$;

revoke all on function public.add_group_member_with_audit(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.remove_group_member_with_audit(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;

grant execute on function public.add_group_member_with_audit(uuid, uuid, uuid)
  to service_role;
grant execute on function public.remove_group_member_with_audit(uuid, uuid, uuid)
  to service_role;
