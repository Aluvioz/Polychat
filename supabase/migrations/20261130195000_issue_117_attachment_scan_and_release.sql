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

comment on column public.attachments.scan_status is
  'pending, clean, blocked or inconclusive; only clean is normally downloadable.';
comment on column public.attachments.released_at is
  'Exceptional release by active TI. Does not overwrite the original scan verdict.';
comment on column public.attachments.release_reason is
  'Mandatory reason recorded for an exceptional TI release.';
