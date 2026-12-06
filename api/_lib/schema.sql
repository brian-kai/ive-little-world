CREATE TABLE IF NOT EXISTS letters (
  id TEXT PRIMARY KEY,
  recipient_to TEXT NOT NULL,
  to_label TEXT NOT NULL,
  author TEXT NOT NULL,
  display_date TEXT NOT NULL,
  body TEXT NOT NULL,
  author_hash TEXT,
  hearts INTEGER NOT NULL DEFAULT 1,
  is_seed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS letter_likes (
  letter_id TEXT NOT NULL REFERENCES letters(id) ON DELETE CASCADE,
  voter_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (letter_id, voter_hash)
);

CREATE TABLE IF NOT EXISTS concerts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  concert_date TEXT NOT NULL,
  venue TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'youtube',
  source_src TEXT NOT NULL,
  duration TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  setlist JSONB NOT NULL DEFAULT '[]'::jsonb,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  owner_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rate_limits (
  rate_key TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (rate_key, window_start)
);

CREATE INDEX IF NOT EXISTS idx_letters_created_at
  ON letters (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_letters_hearts_created
  ON letters (hearts DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_letters_recipient_created
  ON letters (recipient_to, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_letters_author_created
  ON letters (author_hash, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_concerts_created_at
  ON concerts (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_concerts_owner
  ON concerts (owner_hash, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_rate_limits_window_start
  ON rate_limits (window_start);
