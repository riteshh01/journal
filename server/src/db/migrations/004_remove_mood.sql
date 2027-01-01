-- 004_remove_mood.sql: Remove mood column from journal_entries completely

ALTER TABLE journal_entries
  DROP COLUMN IF EXISTS mood;
