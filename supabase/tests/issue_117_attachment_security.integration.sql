-- Issue #117: non-destructive checks for the attachment security schema.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.attachments'::regclass
      and conname = 'attachments_scan_status_check'
  ) then
    raise exception 'Missing scan status constraint';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.attachments'::regclass
      and tgname = 'attachments_enforce_storage_limits'
      and not tgisinternal
  ) then
    raise exception 'Missing atomic storage quota trigger';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.attachments'::regclass
      and tgname = 'attachments_enforce_message_limit'
      and not tgisinternal
  ) then
    raise exception 'Missing five-attachments-per-message trigger';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'attachments'
      and policyname = 'attachments_select_authorized'
  ) then
    raise exception 'Missing authorized attachment read policy';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'attachments'
      and column_name = 'released_at'
  ) then
    raise exception 'Missing exceptional release metadata';
  end if;


  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.attachments'::regclass
      and tgname = 'attachments_server_managed_state'
      and not tgisinternal
  ) then
    raise exception 'Missing server-managed scanner/release state trigger';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.attachments'::regclass
      and conname = 'attachments_storage_reference_scope_check'
  ) then
    raise exception 'Missing storage reference scope constraint';
  end if;

end;
$;
