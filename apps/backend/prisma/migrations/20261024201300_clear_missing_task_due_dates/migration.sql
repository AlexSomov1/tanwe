-- The old create schema coerced a null dueAt to the Unix epoch.
-- Restore tasks created without a due date to the intended nullable state.
UPDATE "tasks"
SET "due_at" = NULL
WHERE "due_at" = TIMESTAMP '1970-01-01 00:00:00';
