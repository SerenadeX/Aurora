-- Migration: Add contest_type column to contacts table.
-- Existing contacts are inferred from class format:
--   digits + H/I/O/M  => WFD
--   digits + A/B/C/D/E/F => ARFD
--   anything else => WFD (safe default)

ALTER TABLE contacts
  ADD COLUMN IF NOT EXISTS contest_type VARCHAR(10) NOT NULL DEFAULT 'WFD';

-- Backfill existing rows
UPDATE contacts
SET contest_type = CASE
  WHEN class ~ '^\d+[ABCDEF]$' THEN 'ARFD'
  ELSE 'WFD'
END;
