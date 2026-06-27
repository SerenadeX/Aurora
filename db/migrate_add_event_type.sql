-- Migration: Add event_type setting for multi-contest support (WFD / ARRL FD)
-- Run this against an existing Aurora database that was initialized before this change.
-- Safe to run multiple times (uses INSERT ... ON CONFLICT DO NOTHING).

INSERT INTO settings (key, value)
VALUES ('event_type', 'WFD')
ON CONFLICT (key) DO NOTHING;
