-- Issue #213: allow the authenticated upload endpoint to register attachment metadata.
-- The existing attachments_insert_member RLS policy remains the authorization
-- boundary. The server-managed-state trigger prevents clients from forging
-- scan verdicts or exceptional-release metadata.
grant insert on table public.attachments to authenticated;
