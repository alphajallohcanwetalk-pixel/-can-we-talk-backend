-- 020_staff_activity_update.sql
-- When a staff member deletes their account the API blanks their email in the activity list (auth.js),
-- but 018 only let it read and add rows. Only the email column may change.
grant update (email) on public.staff_activity to service_role;

-- Verify (must be true):
--   select has_column_privilege('service_role', 'public.staff_activity', 'email', 'update');
