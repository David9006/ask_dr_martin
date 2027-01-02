-- Schema shared by Cloudflare D1 and the local Node dev server.
-- Apply to D1 with: npx wrangler d1 execute ask-dr-martin-db --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  -- Account role: 'owner' (the fixed owner account), 'admin' or 'user'.
  role TEXT NOT NULL DEFAULT 'user',
  -- Timestamp when the account was permanently banned; NULL means active.
  banned_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS answers (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  reanswer_count INTEGER NOT NULL DEFAULT 0,
  -- Root questions leave this NULL. Follow-ups point at the root answer id
  -- (or an archive thread id such as 'seed-running').
  thread_id TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  base_url TEXT NOT NULL,
  model TEXT NOT NULL,
  api_key TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Per-answer content behind the "click here" link, stored as JSON:
-- {"title":"...","sections":[{"title":"...","items":["..."]}]}
CREATE TABLE IF NOT EXISTS answer_guidelines (
  answer_id TEXT PRIMARY KEY REFERENCES answers(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Reader-created clubs. mode is 'in_person' (with a city) or 'online'.
CREATE TABLE IF NOT EXISTS clubs (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'in_person',
  city TEXT,
  level TEXT NOT NULL DEFAULT 'All levels',
  schedule TEXT NOT NULL DEFAULT '',
  place TEXT NOT NULL DEFAULT '',
  blurb TEXT NOT NULL DEFAULT '',
  -- 'public' clubs are listed for everyone; 'private' clubs are only visible
  -- to their members and can be joined through the owner's invite link.
  visibility TEXT NOT NULL DEFAULT 'public',
  invite_token TEXT,
  created_at TEXT NOT NULL
);

-- Club membership and join requests. role is 'owner', 'moderator' or 'member';
-- status is 'active' or 'pending' (a join request waiting for approval).
CREATE TABLE IF NOT EXISTS club_members (
  club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (club_id, user_id)
);

-- In-app notifications shown from the bell icon in the header. The table is
-- feature-agnostic: `kind` names the event and `details` is optional JSON that
-- tells the client what "Check details" should open (NULL shows a delete icon).
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'general',
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  details TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL
);

-- Entries added from Services > Soul cultivating.
CREATE TABLE IF NOT EXISTS soul_entries (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- News articles added by administrators or the Owner.
CREATE TABLE IF NOT EXISTS news (
  id TEXT PRIMARY KEY,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  date TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- One-off migration markers and small app-wide metadata.
CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- The root-question unique index and the follow-up thread index are created
-- lazily by ensureAnswerSchema() after thread_id has been added, so this file
-- can also be applied to databases created before follow-ups existed.
CREATE INDEX IF NOT EXISTS answers_user_created ON answers (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
CREATE INDEX IF NOT EXISTS clubs_created ON clubs (created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS clubs_invite_token ON clubs (invite_token) WHERE invite_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS club_members_user ON club_members (user_id, status);
CREATE INDEX IF NOT EXISTS club_members_club ON club_members (club_id, status);
CREATE INDEX IF NOT EXISTS notifications_user_created ON notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS soul_entries_created ON soul_entries (created_at DESC);
CREATE INDEX IF NOT EXISTS news_date ON news (date DESC, created_at DESC);
