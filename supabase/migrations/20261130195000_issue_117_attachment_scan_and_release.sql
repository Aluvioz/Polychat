-- Issue #117: explicit attachment scan and exceptional-release state.
-- The scanner adapter is an internal academic demonstration component.
-- It is not a general-purpose antivirus and must not be represented as one.
alter table public.attachments
  alter column scan_status set default 'pending';

update public.attachments
set scan_status = 'pending'
where scan_status is null;

alter table public.attachments
  drop constraint if exists attachments_scan_status_check;

alter table public.attachments
  add constraint attachments_scan_status_check
  check (scan_status in ('pending', 'clean', 'blocked', 'inconclusive'));

alter table public.attachments
  add column if not exists released_by_profile_id uuid references public.profiles(id),
  add column if not exists released_at timestamptz,
  add column if not exists release_reason text;

alter table public.attachments
  drop constraint if exists attachments_release_metadata_check;

alter table public.attachments
  add constraint attachments_release_metadata_check
  check (
    (released_by_profile_id is null and released_at is null and release_reason is null)
    or
    (released_by_profile_id is not null and released_at is not null
      and release_reason is not null and length(btrim(release_reason)) between 10 and 500)
  );

create index if not exists attachments_scan_status_idx
  on public.attachments (scan_status, created_at);


-- Keep scanner and exceptional-release fields server-managed. An authenticated
-- user must never be able to insert a forged clean verdict or release record.
create or replace function public.enforce_attachment_server_managed_state()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    if tg_op = 'INSERT' then
      new.scan_status := 'pending';
      new.scan_result := null;
      new.scanned_at := null;
      new.released_by_profile_id := null;
      new.released_at := null;
      new.release_reason := null;
    elsif
      new.scan_status is distinct from old.scan_status
      or new.scan_result is distinct from old.scan_result
      or new.scanned_at is distinct from old.scanned_at
      or new.released_by_profile_id is distinct from old.released_by_profile_id
      or new.released_at is distinct from old.released_at
      or new.release_reason is distinct from old.release_reason
    then
      raise exception 'Attachment scan and release state is server-managed'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists attachments_server_managed_state on public.attachments;
create trigger attachments_server_managed_state
before insert or update on public.attachments
for each row execute function public.enforce_attachment_server_managed_state();

-- Trigger functions are not RPC endpoints. Remove the default PUBLIC execute
-- grant so they cannot be invoked directly through PostgREST.
revoke all on function public.enforce_attachment_server_managed_state() from public, anon, authenticated;


alter table public.attachments
  drop constraint if exists attachments_size_bytes_check;
alter table public.attachments
  add constraint attachments_size_bytes_check
  check (size_bytes between 1 and 10485760);

alter table public.attachments
  drop constraint if exists attachments_mime_type_check;
alter table public.attachments
  add constraint attachments_mime_type_check
  check (mime_type in ('application/pdf', 'image/jpeg'));

-- Serialize capacity/quota checks to prevent concurrent uploads from exceeding
-- configured limits. The existing message-count trigger separately enforces 5.
create or replace function public.enforce_attachment_storage_limits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  owner_profile_id uuid;
  user_quota bigint;
  global_capacity bigint;
  user_used bigint;
  global_used bigint;
begin
  -- Trusted server-role operations (for controlled administrative flows and
  -- isolated integration fixtures) do not pass through end-user quota checks.
  -- The application upload endpoint inserts with the caller JWT, so real user
  -- uploads always execute the checks below.
  if coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role'
     or session_user = 'postgres' then
    return new;
  end if;

  select m.sender_profile_id
    into owner_profile_id
    from public.messages m
   where m.id = new.message_id;

  if owner_profile_id is null then
    raise exception 'Attachment parent message is unavailable'
      using errcode = '23503';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('polychat:attachment:capacity', 0));
  perform pg_advisory_xact_lock(hashtextextended('polychat:attachment:user:' || owner_profile_id::text, 0));

  select q.quota_bytes
    into user_quota
    from public.attachment_user_quotas q
   where q.profile_id = owner_profile_id;

  select c.capacity_bytes
    into global_capacity
    from public.attachment_storage_capacity c
   where c.singleton_id = 1;

  if user_quota is null or user_quota <= 0 or global_capacity is null or global_capacity <= 0 then
    raise exception 'Attachment quotas are not configured by TI'
      using errcode = '23514';
  end if;

  select coalesce(sum(a.size_bytes), 0)
    into user_used
    from public.attachments a
    join public.messages m on m.id = a.message_id
   where m.sender_profile_id = owner_profile_id
     and a.id <> new.id;

  select coalesce(sum(a.size_bytes), 0)
    into global_used
    from public.attachments a
   where a.id <> new.id;

  if user_used + new.size_bytes > user_quota then
    raise exception 'User attachment quota exceeded'
      using errcode = '23514';
  end if;

  if global_used + new.size_bytes > global_capacity then
    raise exception 'Global attachment capacity exceeded'
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

drop trigger if exists attachments_enforce_storage_limits on public.attachments;
create trigger attachments_enforce_storage_limits
before insert or update of message_id, size_bytes
on public.attachments
for each row execute function public.enforce_attachment_storage_limits();

-- This function is SECURITY DEFINER and only exists as a trigger. It must not
-- be directly callable as an exposed-schema RPC by anon/authenticated users.
revoke all on function public.enforce_attachment_storage_limits() from public, anon, authenticated;

comment on column public.attachments.scan_status is
  'pending, clean, blocked or inconclusive; only clean is normally downloadable.';
comment on column public.attachments.released_at is
  'Exceptional release by active TI. Does not overwrite the original scan verdict.';
comment on column public.attachments.release_reason is
  'Mandatory reason recorded for an exceptional TI release.';
