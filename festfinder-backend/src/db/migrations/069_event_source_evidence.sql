-- The Instagram import (services/ingest/instagram.ts, 2026-11-07) keeps the caption a listing was
-- read from beside its source, so the team reviewing it sees what the organiser wrote.
alter table event_sources add column if not exists evidence text;
