-- 005_journal_search_pagination_indexes.sql: Add trigram search and deterministic pagination indexes for journal_entries

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_journal_user_date_id
  ON journal_entries (user_id, entry_date DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_journal_title_trgm
  ON journal_entries USING gin (title gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_journal_content_trgm
  ON journal_entries USING gin (content gin_trgm_ops);
