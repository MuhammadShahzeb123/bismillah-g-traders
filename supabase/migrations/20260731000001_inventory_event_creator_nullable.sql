-- Keep the audit record if a user profile is removed.
-- The foreign key intentionally uses ON DELETE SET NULL, so the column cannot
-- be required after the profile lifecycle completes.

alter table public.inventory_events
  alter column created_by drop not null;
