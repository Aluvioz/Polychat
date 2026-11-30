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

comment on column public.attachments.scan_status is
  'pending, clean, blocked or inconclusive; only clean is normally downloadable.';
comment on column public.attachments.released_at is
  'Exceptional release by active TI. Does not overwrite the original scan verdict.';
comment on column public.attachments.release_reason is
  'Mandatory reason recorded for an exceptional TI release.';
