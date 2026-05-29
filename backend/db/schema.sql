-- ─── MediaSweep Database Schema ───────────────────────────────────────────────
-- Run this file first before seed.js
-- Command: psql -U postgres -d mediasweep -f db/schema.sql

-- Create database (run as postgres superuser separately if needed):
-- CREATE DATABASE mediasweep;

-- ── Users ──────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id             SERIAL PRIMARY KEY,
  name           VARCHAR(100)  NOT NULL,
  email          VARCHAR(100)  UNIQUE NOT NULL,
  password_hash  VARCHAR(255)  NOT NULL,
  avatar_initials VARCHAR(3)   DEFAULT 'U',
  avatar_color   VARCHAR(7)    DEFAULT '#2563EB',
  total_storage  BIGINT        DEFAULT 137438953472,  -- 128 GB in bytes
  created_at     TIMESTAMP     DEFAULT NOW()
);

-- ── Media Files ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS media_files (
  id                SERIAL PRIMARY KEY,
  user_id           INTEGER REFERENCES users(id) ON DELETE CASCADE,
  filename          VARCHAR(255) NOT NULL,
  file_type         VARCHAR(20)  NOT NULL
                    CHECK (file_type IN ('photo','screenshot','download','recorded_video','saved_video')),
  file_size         BIGINT       NOT NULL,          -- bytes
  file_date         TIMESTAMP    NOT NULL,
  source            VARCHAR(20)  NOT NULL
                    CHECK (source IN ('camera','screenshot','download','recorded','saved')),
  is_duplicate      BOOLEAN      DEFAULT FALSE,
  duplicate_group_id INTEGER,
  is_blurry         BOOLEAN      DEFAULT FALSE,
  is_short_clip     BOOLEAN      DEFAULT FALSE,
  is_best_in_group  BOOLEAN      DEFAULT FALSE,
  tags              TEXT[]       DEFAULT '{}',
  description       TEXT,
  is_deleted        BOOLEAN      DEFAULT FALSE,
  deleted_at        TIMESTAMP,
  is_secured        BOOLEAN      DEFAULT FALSE,
  thumbnail_color   VARCHAR(7)   DEFAULT '#CBD5E1',  -- placeholder color for demo
  created_at        TIMESTAMP    DEFAULT NOW()
);

-- ── Albums ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS albums (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER REFERENCES users(id) ON DELETE CASCADE,
  name          VARCHAR(100) NOT NULL,
  description   TEXT,
  is_secure     BOOLEAN      DEFAULT FALSE,
  passcode_hash VARCHAR(255),
  cover_color   VARCHAR(7)   DEFAULT '#2563EB',
  created_at    TIMESTAMP    DEFAULT NOW()
);

-- ── Album ↔ Media Junction ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS album_media (
  album_id  INTEGER REFERENCES albums(id)       ON DELETE CASCADE,
  media_id  INTEGER REFERENCES media_files(id)  ON DELETE CASCADE,
  added_at  TIMESTAMP DEFAULT NOW(),
  PRIMARY KEY (album_id, media_id)
);

-- ── Cleanup History ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cleanup_history (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER REFERENCES users(id) ON DELETE CASCADE,
  action_type   VARCHAR(50),   -- 'bulk_delete' | 'single_delete' | 'undo'
  files_deleted INTEGER        DEFAULT 0,
  space_freed   BIGINT         DEFAULT 0,
  file_ids      INTEGER[]      DEFAULT '{}',
  cleaned_at    TIMESTAMP      DEFAULT NOW(),
  undone        BOOLEAN        DEFAULT FALSE,
  undone_at     TIMESTAMP
);

-- ── Indexes for query performance ─────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_media_user        ON media_files(user_id);
CREATE INDEX IF NOT EXISTS idx_media_type        ON media_files(file_type);
CREATE INDEX IF NOT EXISTS idx_media_source      ON media_files(source);
CREATE INDEX IF NOT EXISTS idx_media_duplicate   ON media_files(is_duplicate);
CREATE INDEX IF NOT EXISTS idx_media_deleted     ON media_files(is_deleted);
CREATE INDEX IF NOT EXISTS idx_media_date        ON media_files(file_date);
CREATE INDEX IF NOT EXISTS idx_media_size        ON media_files(file_size DESC);
CREATE INDEX IF NOT EXISTS idx_cleanup_user      ON cleanup_history(user_id);
CREATE INDEX IF NOT EXISTS idx_album_user        ON albums(user_id);

-- Confirmation
SELECT 'Schema created successfully' AS status;
