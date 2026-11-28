-- Repair Issue #109 idempotency schema that was recorded in remote migration
-- history but was absent from the live public.messages table.
alter table public.messages
  add column if not exists client_message_id uuid;

create unique index if not exists messages_sender_client_message_unique
  on public.messages (sender_profile_id, client_message_id);

comment on column public.messages.client_message_id is
  'Client-generated idempotency key. Reused on retries so one logical send creates at most one row.';

grant insert (client_message_id) on table public.messages to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'messages'
     ) then
    execute 'alter publication supabase_realtime add table public.messages';
  end if;
end;
$$;
