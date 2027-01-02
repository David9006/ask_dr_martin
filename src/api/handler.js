import { fail, json, readJson, isEmail, normalizeEmail, bearerToken } from './http.js';
import { hashPassword, verifyPassword, randomToken, sha256Hex, encryptSecret, decryptSecret } from './crypto.js';

const SESSION_DAYS = 30;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 8;
const MAX_QUESTION = 500;
const MAX_ANSWER = 8000;
const MAX_REANSWERS = 5;

// Account roles. Registration always creates a normal 'user'; only an admin
// or the owner can change roles, and the owner account is fixed to this email.
const OWNER_EMAIL = 'david90062010@163.com';
const USER_ROLE_USER = 'user';
const USER_ROLE_ADMIN = 'admin';
const USER_ROLE_OWNER = 'owner';
const USER_ROLE_COLUMN_SQL = "ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'";
const USER_BANNED_COLUMN_SQL = 'ALTER TABLE users ADD COLUMN banned_at TEXT';
let userSchemaReady = false;

function normalizeUserRole(value) {
  const role = String(value || '').trim().toLowerCase();
  if (role === USER_ROLE_OWNER || role === USER_ROLE_ADMIN) return role;
  return USER_ROLE_USER;
}

function isAdminRole(role) {
  return role === USER_ROLE_ADMIN || role === USER_ROLE_OWNER;
}

// users.role was added after the first deployment, so add it lazily and assign
// the fixed owner account when it exists. The owner stays the owner even if an
// admin tries to change it (the admin endpoints refuse owner targets).
async function ensureUserSchema(db) {
  if (userSchemaReady) return;
  try {
    await db.prepare('SELECT role FROM users LIMIT 1').first();
  } catch (err) {
    if (!/no such column/i.test(String(err && err.message))) throw err;
    try {
      await db.prepare(USER_ROLE_COLUMN_SQL).run();
    } catch (alterErr) {
      if (!/duplicate column/i.test(String(alterErr && alterErr.message))) throw alterErr;
    }
  }
  try {
    await db
      .prepare("UPDATE users SET role = 'user' WHERE role IS NULL OR trim(role) = '' OR role NOT IN ('owner', 'admin', 'user')")
      .run();
  } catch (err) {
    /* ignore on older SQLite builds that dislike the NOT IN predicate */
  }
  try {
    await db.prepare('SELECT banned_at FROM users LIMIT 1').first();
  } catch (err) {
    if (!/no such column/i.test(String(err && err.message))) throw err;
    try {
      await db.prepare(USER_BANNED_COLUMN_SQL).run();
    } catch (alterErr) {
      if (!/duplicate column/i.test(String(alterErr && alterErr.message))) throw alterErr;
    }
  }
  const owner = await db.prepare("SELECT id FROM users WHERE role = 'owner' LIMIT 1").first();
  if (!owner) {
    await db
      .prepare("UPDATE users SET role = 'owner' WHERE lower(email) = lower(?)")
      .bind(OWNER_EMAIL)
      .run();
  }
  userSchemaReady = true;
}

// answer_guidelines, reanswer_count and thread_id were added after the initial
// deployment. Create/alter them on first use so code can ship before (or
// without) a manual wrangler migration; schema.sql stays the source of truth
// for fresh databases.
const GUIDELINES_TABLE_SQL = `CREATE TABLE IF NOT EXISTS answer_guidelines (
  answer_id TEXT PRIMARY KEY REFERENCES answers(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
)`;
const REANSWER_COLUMN_SQL = 'ALTER TABLE answers ADD COLUMN reanswer_count INTEGER NOT NULL DEFAULT 0';
const THREAD_COLUMN_SQL = 'ALTER TABLE answers ADD COLUMN thread_id TEXT';
const ROOT_QUESTION_INDEX_SQL =
  'CREATE UNIQUE INDEX IF NOT EXISTS answers_user_root_question ON answers (user_id, lower(question)) WHERE thread_id IS NULL';
const THREAD_INDEX_SQL = 'CREATE INDEX IF NOT EXISTS answers_thread ON answers (thread_id, created_at)';
const ARCHIVE_THREAD_IDS = new Set(['seed-running']);
let answerSchemaReady = false;

async function ensureAnswerSchema(db) {
  if (answerSchemaReady) return;
  try {
    await db.prepare('SELECT 1 FROM answer_guidelines LIMIT 1').first();
  } catch (err) {
    if (!/no such table/i.test(String(err && err.message))) throw err;
    await db.prepare(GUIDELINES_TABLE_SQL).run();
  }
  for (const [column, sql] of [
    ['reanswer_count', REANSWER_COLUMN_SQL],
    ['thread_id', THREAD_COLUMN_SQL]
  ]) {
    try {
      await db.prepare(`SELECT ${column} FROM answers LIMIT 1`).first();
    } catch (err) {
      if (!/no such column/i.test(String(err && err.message))) throw err;
      try {
        await db.prepare(sql).run();
      } catch (alterErr) {
        if (!/duplicate column/i.test(String(alterErr && alterErr.message))) throw alterErr;
      }
    }
  }
  await db.prepare('DROP INDEX IF EXISTS answers_user_question').run();
  await db.prepare(ROOT_QUESTION_INDEX_SQL).run();
  await db.prepare(THREAD_INDEX_SQL).run();
  answerSchemaReady = true;
}

const CLUBS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS clubs (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'in_person',
  city TEXT,
  level TEXT NOT NULL DEFAULT 'All levels',
  schedule TEXT NOT NULL DEFAULT '',
  place TEXT NOT NULL DEFAULT '',
  blurb TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'public',
  invite_token TEXT,
  created_at TEXT NOT NULL
)`;
// Clubs predate the public/private split, so add the columns on first use.
const CLUB_VISIBILITY_COLUMN_SQL = "ALTER TABLE clubs ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public'";
const CLUB_INVITE_COLUMN_SQL = 'ALTER TABLE clubs ADD COLUMN invite_token TEXT';
const CLUB_INVITE_INDEX_SQL =
  'CREATE UNIQUE INDEX IF NOT EXISTS clubs_invite_token ON clubs (invite_token) WHERE invite_token IS NOT NULL';
const CLUB_MEMBERS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS club_members (
  club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (club_id, user_id)
)`;
const APP_META_TABLE_SQL = `CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
)`;
const NOTIFICATIONS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'general',
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  details TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL
)`;
const NOTIFICATION_DETAILS_COLUMN_SQL = 'ALTER TABLE notifications ADD COLUMN details TEXT';
const NOTIFICATIONS_INDEX_SQL =
  'CREATE INDEX IF NOT EXISTS notifications_user_created ON notifications (user_id, created_at DESC)';
let notificationsSchemaReady = false;
const SOUL_ENTRIES_TABLE_SQL = `CREATE TABLE IF NOT EXISTS soul_entries (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
)`;
const SOUL_ENTRIES_INDEX_SQL = 'CREATE INDEX IF NOT EXISTS soul_entries_created ON soul_entries (created_at DESC)';
let soulSchemaReady = false;
const NEWS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS news (
  id TEXT PRIMARY KEY,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  date TEXT NOT NULL,
  created_at TEXT NOT NULL
)`;
const NEWS_INDEX_SQL = 'CREATE INDEX IF NOT EXISTS news_date ON news (date DESC, created_at DESC)';
let newsSchemaReady = false;
const CLUB_CITY_MIGRATION_KEY = 'clubs.city.normalized.v1';

// The four sample clubs from the textbook are seeded as official, open clubs
// hosted by a disabled system account so membership works like any other club.
const OFFICIAL_EMAIL = 'dr.martin@ask-dr-martin.invalid';
const OFFICIAL_USERNAME = 'Dr. Martin';
const OFFICIAL_CLUBS = [
  {
    id: 'riverside',
    name: 'Riverside Running Club',
    mode: 'in_person',
    city: 'London',
    level: 'All levels',
    schedule: 'Tue & Thu · 18:30',
    place: 'Riverside Park, north gate',
    blurb: 'Two social loops of 5 km or 10 km, with a coach at the back so nobody runs alone.',
    createdAt: '2026-01-04T00:00:00.000Z'
  },
  {
    id: 'early-bird',
    name: 'Early Bird Walkers',
    mode: 'in_person',
    city: 'London',
    level: 'Beginner friendly',
    schedule: 'Mon, Wed & Fri · 07:00',
    place: 'Lakeside loop, café steps',
    blurb: 'A brisk 3 km walk before work. Ideal if you are building up to your first run.',
    createdAt: '2026-01-03T00:00:00.000Z'
  },
  {
    id: 'trail-riders',
    name: 'Weekend Trail Riders',
    mode: 'in_person',
    city: 'Bristol',
    level: 'Intermediate',
    schedule: 'Sat · 08:00',
    place: 'Hilltop car park',
    blurb: 'A 25 km mixed-surface ride with a coffee stop halfway. Helmets are required.',
    createdAt: '2026-01-02T00:00:00.000Z'
  },
  {
    id: 'online-run-club',
    name: "Dr. Martin's Online Run Club",
    mode: 'online',
    city: '',
    level: 'All levels',
    schedule: 'Anytime · weekly check-in',
    place: 'Online — share your run in the group',
    blurb: 'A fully online club for readers anywhere: follow the weekly plan, log your runs and cheer each other on.',
    createdAt: '2026-01-01T00:00:00.000Z'
  }
];
const OFFICIAL_CLUB_IDS = OFFICIAL_CLUBS.map((club) => club.id);
let clubsSchemaReady = false;

async function ensureTable(db, name, sql) {
  try {
    await db.prepare(`SELECT 1 FROM ${name} LIMIT 1`).first();
  } catch (err) {
    if (!/no such table/i.test(String(err && err.message))) throw err;
    await db.prepare(sql).run();
  }
}

async function ensureNotificationSchema(db) {
  if (notificationsSchemaReady) return;
  await ensureTable(db, 'notifications', NOTIFICATIONS_TABLE_SQL);
  try {
    await db.prepare('SELECT details FROM notifications LIMIT 1').first();
  } catch (err) {
    if (!/no such column/i.test(String(err && err.message))) throw err;
    try {
      await db.prepare(NOTIFICATION_DETAILS_COLUMN_SQL).run();
    } catch (alterErr) {
      if (!/duplicate column/i.test(String(alterErr && alterErr.message))) throw alterErr;
    }
  }
  try {
    await db.prepare(NOTIFICATIONS_INDEX_SQL).run();
  } catch (err) {
    /* the index is an optimisation only */
  }
  notificationsSchemaReady = true;
}

async function ensureSoulSchema(db) {
  if (soulSchemaReady) return;
  await ensureTable(db, 'soul_entries', SOUL_ENTRIES_TABLE_SQL);
  try {
    await db.prepare(SOUL_ENTRIES_INDEX_SQL).run();
  } catch (err) {
    /* older SQLite builds may skip the optional index */
  }
  soulSchemaReady = true;
}

async function ensureNewsSchema(db) {
  if (newsSchemaReady) return;
  await ensureTable(db, 'news', NEWS_TABLE_SQL);
  try {
    await db.prepare(NEWS_INDEX_SQL).run();
  } catch (err) {
    /* older SQLite builds may skip the optional index */
  }
  newsSchemaReady = true;
}

async function seedOfficialClubs(db) {
  await db
    .prepare('INSERT OR IGNORE INTO users (email, username, password_hash, created_at) VALUES (?, ?, ?, ?)')
    .bind(OFFICIAL_EMAIL, OFFICIAL_USERNAME, '!disabled!', OFFICIAL_CLUBS[OFFICIAL_CLUBS.length - 1].createdAt)
    .run();
  const owner = await db
    .prepare('SELECT id FROM users WHERE email = ? AND username = ?')
    .bind(OFFICIAL_EMAIL, OFFICIAL_USERNAME)
    .first();
  if (!owner) return;
  for (const club of OFFICIAL_CLUBS) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO clubs (id, user_id, name, mode, city, level, schedule, place, blurb, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        club.id,
        owner.id,
        club.name,
        club.mode,
        club.city || null,
        club.level,
        club.schedule,
        club.place,
        club.blurb,
        club.createdAt
      )
      .run();
  }
}

async function normalizeExistingClubCities(db) {
  const done = await db
    .prepare('SELECT value FROM app_meta WHERE key = ?')
    .bind(CLUB_CITY_MIGRATION_KEY)
    .first();
  if (done) return;

  const { results } = await db
    .prepare("SELECT id, city FROM clubs WHERE mode = 'in_person' AND city IS NOT NULL AND trim(city) != ''")
    .all();
  const rows = results || [];
  const unique = [];
  for (const row of rows) {
    const raw = cleanSingleLine(row.city);
    if (raw && unique.indexOf(raw) === -1) unique.push(raw);
  }

  const resolved = new Map();
  for (const raw of unique) {
    const result = await resolveCityByMap(raw);
    if (result.error === 'unavailable') return;
    if (result.city) resolved.set(raw, result.city);
  }

  for (const row of rows) {
    const raw = cleanSingleLine(row.city);
    const city = resolved.get(raw);
    if (city && city !== row.city) {
      await db.prepare('UPDATE clubs SET city = ? WHERE id = ?').bind(city, row.id).run();
    }
  }

  await db
    .prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)')
    .bind(CLUB_CITY_MIGRATION_KEY, new Date().toISOString())
    .run();
}

async function ensureClubsSchema(db) {
  if (clubsSchemaReady) return;
  await ensureTable(db, 'clubs', CLUBS_TABLE_SQL);
  await ensureTable(db, 'club_members', CLUB_MEMBERS_TABLE_SQL);
  await ensureTable(db, 'app_meta', APP_META_TABLE_SQL);
  await ensureNotificationSchema(db);
  for (const [column, sql] of [
    ['visibility', CLUB_VISIBILITY_COLUMN_SQL],
    ['invite_token', CLUB_INVITE_COLUMN_SQL]
  ]) {
    try {
      await db.prepare(`SELECT ${column} FROM clubs LIMIT 1`).first();
    } catch (err) {
      if (!/no such column/i.test(String(err && err.message))) throw err;
      try {
        await db.prepare(sql).run();
      } catch (alterErr) {
        if (!/duplicate column/i.test(String(alterErr && alterErr.message))) throw alterErr;
      }
    }
  }
  try {
    await db.prepare(CLUB_INVITE_INDEX_SQL).run();
  } catch (err) {
    /* the index is an optimisation only — older SQLite builds may skip it */
  }
  await normalizeExistingClubCities(db);
  await seedOfficialClubs(db);
  // Existing clubs created before club_members existed still need an owner row.
  await db
    .prepare(
      `INSERT OR IGNORE INTO club_members (club_id, user_id, role, status, created_at, updated_at)
       SELECT c.id, c.user_id, 'owner', 'active', c.created_at, c.created_at
       FROM clubs c`
    )
    .run();
  clubsSchemaReady = true;
}

// Best-effort throttle. Each isolate keeps its own map, so this slows down
// brute force rather than guaranteeing a global limit.
const loginFailures = new Map();

export async function handleApi(request, env, options = {}) {
  if (request.method === 'OPTIONS') return preflightResponse();

  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
  const route = `${request.method} ${path}`;

  if (route === 'GET /health') return json(200, { ok: true });

  const db = env && env.DB;
  if (!db) return fail(500, 'db_unbound', 'The D1 binding "DB" is not configured for this deployment.');

  try {
    await ensureUserSchema(db);

    if (request.method === 'GET') {
      const membersMatch = /^\/clubs\/([A-Za-z0-9_-]+)\/members$/.exec(path);
      if (membersMatch) return await getClubMembers(request, db, membersMatch[1]);
      const clubMatch = /^\/clubs\/([A-Za-z0-9_-]+)$/.exec(path);
      if (clubMatch) return await getClub(request, db, clubMatch[1]);
      const followUpsMatch = /^\/questions\/([A-Za-z0-9_-]+)\/followups$/.exec(path);
      if (followUpsMatch) return await listFollowUps(request, db, followUpsMatch[1]);
    }
    if (request.method === 'DELETE') {
      const notificationMatch = /^\/notifications\/([A-Za-z0-9_-]+)$/.exec(path);
      if (notificationMatch) return await deleteNotification(request, db, notificationMatch[1]);
      const membershipMatch = /^\/clubs\/([A-Za-z0-9_-]+)\/membership$/.exec(path);
      if (membershipMatch) return await leaveClub(request, db, membershipMatch[1]);
      const memberMatch = /^\/clubs\/([A-Za-z0-9_-]+)\/members\/(\d+)$/.exec(path);
      if (memberMatch) return await removeClubMember(request, db, memberMatch[1], memberMatch[2]);
      const clubMatch = /^\/clubs\/([A-Za-z0-9_-]+)$/.exec(path);
      if (clubMatch) return await deleteClub(request, db, clubMatch[1]);
      const soulMatch = /^\/soul-entries\/([A-Za-z0-9_-]+)$/.exec(path);
      if (soulMatch) return await deleteSoulEntry(request, db, soulMatch[1]);
      const match = /^\/answers\/([A-Za-z0-9_-]+)$/.exec(path);
      if (match) return await deleteAnswer(request, db, match[1]);
    }
    if (request.method === 'PUT') {
      const userRoleMatch = /^\/admin\/users\/(\d+)\/role$/.exec(path);
      if (userRoleMatch) return await updateUserRole(request, db, userRoleMatch[1]);
      const memberMatch = /^\/clubs\/([A-Za-z0-9_-]+)\/members\/(\d+)$/.exec(path);
      if (memberMatch) return await updateClubMemberRole(request, db, memberMatch[1], memberMatch[2]);
      const clubMatch = /^\/clubs\/([A-Za-z0-9_-]+)$/.exec(path);
      if (clubMatch) return await updateClub(request, db, clubMatch[1]);
      const soulMatch = /^\/soul-entries\/([A-Za-z0-9_-]+)$/.exec(path);
      if (soulMatch) return await updateSoulEntry(request, db, soulMatch[1]);
    }
    if (request.method === 'POST') {
      const banMatch = /^\/admin\/users\/(\d+)\/ban$/.exec(path);
      if (banMatch) return await banUser(request, db, banMatch[1]);
      const joinMatch = /^\/clubs\/([A-Za-z0-9_-]+)\/join$/.exec(path);
      if (joinMatch) return await requestJoinClub(request, db, joinMatch[1]);
      const approveMatch = /^\/clubs\/([A-Za-z0-9_-]+)\/members\/(\d+)\/approve$/.exec(path);
      if (approveMatch) return await approveClubMember(request, db, approveMatch[1], approveMatch[2]);
      const reanswerMatch = /^\/answers\/([A-Za-z0-9_-]+)\/reanswer$/.exec(path);
      if (reanswerMatch) return await reanswerAnswer(request, db, reanswerMatch[1]);
      const match = /^\/answers\/([A-Za-z0-9_-]+)\/guidelines$/.exec(path);
      if (match) return await saveAnswerGuidelines(request, db, match[1]);
      const followUpMatch = /^\/questions\/([A-Za-z0-9_-]+)\/followups$/.exec(path);
      if (followUpMatch) return await saveFollowUp(request, db, followUpMatch[1]);
    }

    switch (route) {
      case 'POST /auth/register':
        return await register(request, db);
      case 'POST /auth/login':
        return await login(request, db, options.ip);
      case 'POST /auth/logout':
        return await logout(request, db);
      case 'GET /auth/me':
        return await me(request, db);
      case 'PUT /auth/account':
        return await updateAccount(request, db);
      case 'GET /admin/users':
        return await listAdminUsers(request, db);
      case 'GET /questions':
        return await listPublicQuestions(request, db);
      case 'GET /questions/lookup':
        return await lookupQuestion(request, db);
      case 'GET /answers':
        return await listAnswers(request, db);
      case 'POST /answers':
        return await saveAnswer(request, db);
      case 'GET /clubs':
        return await listClubs(request, db);
      case 'POST /clubs':
        return await createClub(request, db);
      case 'GET /notifications':
        return await listNotifications(request, db);
      case 'POST /notifications/read-all':
        return await markAllNotificationsRead(request, db);
      case 'GET /soul-entries':
        return await listSoulEntries(request, db);
      case 'POST /soul-entries':
        return await createSoulEntry(request, db);
      case 'GET /news':
        return await listNews(request, db);
      case 'POST /news':
        return await createNews(request, db);
      case 'GET /geo/reverse':
        return await reverseGeocode(request);
      case 'GET /geo/geocode':
        return await geocodeCity(request);
      case 'GET /settings':
        return await getSettings(request, db, env.SETTINGS_KEY);
      case 'POST /settings':
        return await saveSettings(request, db, env.SETTINGS_KEY);
      default:
        return fail(404, 'not_found', 'Unknown API route.');
    }
  } catch (err) {
    // A missing table almost always means schema.sql was never applied to this
    // database; say so instead of a generic 500.
    if (/no such table/i.test(String(err && err.message))) {
      console.error('[api] missing table', err.message);
      return fail(
        503,
        'schema_missing',
        'The database is missing a table. Apply the schema: npx wrangler d1 execute ask-dr-martin-db --remote --file=./schema.sql'
      );
    }

    const status = err.status || 500;
    // httpError sets both status and code: the message is meant for the client.
    if (err.status && err.code) {
      console.error('[api]', status, err.code, err.message);
      return fail(status, err.code, err.message);
    }
    if (status >= 500) console.error('[api]', err);
    return fail(status, err.code || 'server_error', status >= 500 ? 'Unexpected server error.' : err.message);
  }
}

function preflightResponse() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Max-Age': '600'
    }
  });
}

/* ------------------------------------------------------------------ users */

const USERNAME_RE = /^[a-zA-Z0-9._-]{3,20}$/;

function publicUser(row) {
  return {
    id: Number(row.id),
    email: row.email,
    username: row.username,
    role: normalizeUserRole(row.role),
    banned: Boolean(row.banned_at || row.banned),
    bannedAt: row.banned_at || row.bannedAt || null,
    createdAt: row.created_at || row.createdAt
  };
}

async function register(request, db) {
  await ensureUserSchema(db);
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const username = String(body.username || '').trim();

  if (!isEmail(email)) return fail(400, 'invalid_email', 'Enter a valid email address.');
  if (!USERNAME_RE.test(username)) {
    return fail(400, 'invalid_username', 'Use 3 to 20 letters, numbers, dots, dashes or underscores.');
  }
  if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 200) {
    return fail(400, 'invalid_password', 'Use a password with at least 8 characters.');
  }

  const existing = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existing) return fail(409, 'email_taken', 'That email is already registered. Try logging in.');

  const taken = await db.prepare('SELECT id FROM users WHERE username = ?').bind(username).first();
  if (taken) return fail(409, 'username_taken', 'That username is taken. Try another one.');

  const passwordHash = await hashPassword(body.password);
  const createdAt = new Date().toISOString();

  // Self-registration always creates a normal account. The only exception is
  // the fixed owner email when no owner account exists yet.
  let role = USER_ROLE_USER;
  if (email === OWNER_EMAIL) {
    const owner = await db.prepare("SELECT id FROM users WHERE role = 'owner' LIMIT 1").first();
    if (!owner) role = USER_ROLE_OWNER;
  }

  let info;
  try {
    info = await db
      .prepare('INSERT INTO users (email, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(email, username, passwordHash, role, createdAt)
      .run();
  } catch (err) {
    // Someone else claimed the address or the name between the checks above.
    if (/UNIQUE/i.test(String(err && err.message))) {
      return fail(409, 'username_taken', 'That email or username is already taken. Try another one.');
    }
    throw err;
  }

  const user = { id: Number(info.meta.last_row_id), email, username, role, banned: false, bannedAt: null, createdAt };
  return issueSession(db, user, 201);
}

async function login(request, db, ip) {
  await ensureUserSchema(db);
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';

  if (!email || !password) {
    return fail(400, 'missing_fields', 'Enter your email and password.');
  }

  const throttleKey = `${ip || 'unknown'}|${email}`;
  if (isThrottled(throttleKey)) {
    return fail(429, 'too_many_attempts', 'Too many failed attempts. Try again in 15 minutes.');
  }

  const row = await db
    .prepare('SELECT id, email, username, password_hash, role, banned_at, created_at FROM users WHERE email = ? LIMIT 1')
    .bind(email)
    .first();

  const valid = Boolean(row) && (await verifyPassword(password, row.password_hash));
  if (!valid) {
    noteFailure(throttleKey);
    return fail(401, 'invalid_credentials', 'Wrong email or password.');
  }
  if (row.banned_at) {
    loginFailures.delete(throttleKey);
    return fail(403, 'account_banned', 'This account has been permanently banned.');
  }

  loginFailures.delete(throttleKey);
  return issueSession(db, publicUser(row), 200);
}

async function issueSession(db, user, status) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await db
    .prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256Hex(token), user.id, new Date().toISOString(), expiresAt)
    .run();
  return json(status, { token, expiresAt, user });
}

async function currentUser(request, db) {
  const token = bearerToken(request);
  if (!token) return null;

  await ensureUserSchema(db);
  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare(
      `SELECT s.expires_at, u.id, u.email, u.username, u.role, u.banned_at, u.created_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .bind(tokenHash)
    .first();

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }
  if (row.banned_at) {
    await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(row.id).run();
    return null;
  }
  return { ...publicUser(row), tokenHash };
}

async function logout(request, db) {
  const token = bearerToken(request);
  if (token) {
    await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(token)).run();
  }
  return json(200, { ok: true });
}

async function me(request, db) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');
  return json(200, { user: publicUser(user) });
}

async function updateAccount(request, db) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  const body = await readJson(request);
  const row = await db
    .prepare('SELECT id, email, username, password_hash, role, created_at FROM users WHERE id = ?')
    .bind(user.id)
    .first();
  if (!row) return fail(401, 'invalid_session', 'Please log in again.');

  const nextUsername = body.username === undefined ? row.username : String(body.username || '').trim();
  const nextEmail = body.email === undefined ? normalizeEmail(row.email) : normalizeEmail(body.email);
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

  if (!USERNAME_RE.test(nextUsername)) {
    return fail(400, 'invalid_username', 'Use 3 to 20 letters, numbers, dots, dashes or underscores.');
  }
  if (!isEmail(nextEmail)) return fail(400, 'invalid_email', 'Enter a valid email address.');
  if (newPassword && (newPassword.length < 8 || newPassword.length > 200)) {
    return fail(400, 'invalid_password', 'Use a password with at least 8 characters.');
  }

  const usernameChanged = nextUsername !== String(row.username);
  const emailChanged = nextEmail !== normalizeEmail(row.email);
  const passwordChanged = Boolean(newPassword);

  if (usernameChanged) {
    const taken = await db
      .prepare('SELECT id FROM users WHERE username = ? AND id != ?')
      .bind(nextUsername, row.id)
      .first();
    if (taken) return fail(409, 'username_taken', 'That username is taken. Try another one.');
  }
  if (emailChanged) {
    const taken = await db
      .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
      .bind(nextEmail, row.id)
      .first();
    if (taken) return fail(409, 'email_taken', 'That email is already registered.');
  }

  const needsPassword = emailChanged || passwordChanged;
  if (needsPassword) {
    if (!currentPassword) {
      return fail(
        400,
        'current_password_required',
        emailChanged
          ? 'Enter your current password to change your email.'
          : 'Enter your current password to change your password.'
      );
    }
    const valid = await verifyPassword(currentPassword, row.password_hash);
    if (!valid) return fail(400, 'invalid_current_password', 'Current password is incorrect.');
  }

  let passwordHash = row.password_hash;
  if (passwordChanged) passwordHash = await hashPassword(newPassword);

  try {
    await db
      .prepare('UPDATE users SET email = ?, username = ?, password_hash = ? WHERE id = ?')
      .bind(nextEmail, nextUsername, passwordHash, row.id)
      .run();
  } catch (err) {
    if (/UNIQUE/i.test(String(err && err.message))) {
      const message = String(err.message);
      if (/email/i.test(message)) return fail(409, 'email_taken', 'That email is already registered.');
      if (/username/i.test(message)) return fail(409, 'username_taken', 'That username is taken. Try another one.');
      return fail(409, 'account_conflict', 'That email or username is already taken.');
    }
    throw err;
  }

  if (passwordChanged) {
    // Keep the current device signed in; other sessions use the old password.
    await db
      .prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?')
      .bind(row.id, user.tokenHash)
      .run();
  }

  const updated = await db
    .prepare('SELECT id, email, username, role, banned_at, created_at FROM users WHERE id = ?')
    .bind(row.id)
    .first();
  return json(200, { user: publicUser(updated), passwordChanged });
}

async function listAdminUsers(request, db) {
  await ensureUserSchema(db);
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');
  if (!isAdminRole(user.role)) {
    return fail(403, 'forbidden', 'Only administrators can manage user accounts.');
  }

  const url = new URL(request.url);
  const query = String(url.searchParams.get('q') || '').trim().toLowerCase();
  const baseSelect =
    'SELECT id, email, username, role, banned_at, created_at FROM users WHERE email != ?';
  let rows;
  if (query) {
    const like = '%' + query.replace(/[\\%_]/g, '\\$&') + '%';
    const result = await db
      .prepare(
        `${baseSelect} AND (lower(username) LIKE ? ESCAPE '\\' OR lower(email) LIKE ? ESCAPE '\\')
         ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, lower(username), id
         LIMIT 200`
      )
      .bind(OFFICIAL_EMAIL, like, like)
      .all();
    rows = result.results;
  } else {
    const result = await db
      .prepare(
        `${baseSelect}
         ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, lower(username), id
         LIMIT 500`
      )
      .bind(OFFICIAL_EMAIL)
      .all();
    rows = result.results;
  }

  const users = (rows || []).map((row) => publicUser(row));
  return json(200, { users, total: users.length });
}

async function updateUserRole(request, db, id) {
  await ensureUserSchema(db);
  const actor = await currentUser(request, db);
  if (!actor) return fail(401, 'invalid_session', 'Please log in again.');
  if (!isAdminRole(actor.role)) {
    return fail(403, 'forbidden', 'Only administrators can manage user accounts.');
  }

  const body = await readJson(request);
  const nextRole = String(body.role || '').trim().toLowerCase();
  if (nextRole !== USER_ROLE_ADMIN && nextRole !== USER_ROLE_USER) {
    return fail(400, 'invalid_role', 'Role must be admin or user.');
  }

  const target = await db
    .prepare('SELECT id, email, username, role, banned_at, created_at FROM users WHERE id = ? AND email != ?')
    .bind(id, OFFICIAL_EMAIL)
    .first();
  if (!target) return fail(404, 'user_not_found', 'That account does not exist.');

  const currentRole = normalizeUserRole(target.role);
  if (currentRole === USER_ROLE_OWNER || normalizeEmail(target.email) === OWNER_EMAIL) {
    return fail(403, 'owner_role_fixed', "The owner account's role cannot be changed.");
  }
  if (Number(target.id) === Number(actor.id)) {
    return fail(403, 'cannot_change_own_role', 'You cannot change your own account role.');
  }
  if (target.banned_at) {
    return fail(403, 'user_banned', 'Banned accounts cannot have their role changed.');
  }

  if (currentRole === nextRole) {
    return json(200, { user: publicUser(target), updated: false });
  }

  await db
    .prepare("UPDATE users SET role = ? WHERE id = ? AND role != 'owner'")
    .bind(nextRole, target.id)
    .run();
  const updated = await db
    .prepare('SELECT id, email, username, role, banned_at, created_at FROM users WHERE id = ?')
    .bind(target.id)
    .first();
  return json(200, { user: publicUser(updated), updated: true });
}

async function banUser(request, db, id) {
  await ensureUserSchema(db);
  const actor = await currentUser(request, db);
  if (!actor) return fail(401, 'invalid_session', 'Please log in again.');
  if (!isAdminRole(actor.role)) {
    return fail(403, 'forbidden', 'Only administrators can manage user accounts.');
  }

  const target = await db
    .prepare('SELECT id, email, username, role, banned_at, created_at FROM users WHERE id = ? AND email != ?')
    .bind(id, OFFICIAL_EMAIL)
    .first();
  if (!target) return fail(404, 'user_not_found', 'That account does not exist.');

  const targetRole = normalizeUserRole(target.role);
  if (targetRole === USER_ROLE_OWNER || normalizeEmail(target.email) === OWNER_EMAIL) {
    return fail(403, 'owner_cannot_be_banned', 'The owner account cannot be banned.');
  }
  if (Number(target.id) === Number(actor.id)) {
    return fail(403, 'cannot_ban_self', 'You cannot ban your own account.');
  }
  if (target.banned_at) {
    return json(200, { user: publicUser(target), banned: true, alreadyBanned: true });
  }

  const now = new Date().toISOString();
  await db.prepare('UPDATE users SET banned_at = ? WHERE id = ?').bind(now, target.id).run();
  await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(target.id).run();
  const updated = await db
    .prepare('SELECT id, email, username, role, banned_at, created_at FROM users WHERE id = ?')
    .bind(target.id)
    .first();
  return json(200, { user: publicUser(updated), banned: true });
}

/* ---------------------------------------------------------------- answers */

const MAX_GUIDELINE_SECTIONS = 6;
const MAX_GUIDELINE_ITEMS = 8;
const MAX_GUIDELINE_TITLE = 120;
const MAX_GUIDELINE_ITEM = 400;
const MAX_GUIDELINES_BYTES = 8000;

// Guidelines are {title, sections:[{title, items:[string]}]}. Accept either an
// object or its JSON string, trim to a bounded shape and return null if empty.
function normalizeGuidelines(raw) {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch (err) {
      return null;
    }
  }
  if (Array.isArray(value)) value = { title: '', sections: value };
  if (!value || typeof value !== 'object') return null;

  const title = typeof value.title === 'string' ? value.title.trim().slice(0, MAX_GUIDELINE_TITLE) : '';
  const sourceSections = Array.isArray(value.sections) ? value.sections : [];
  const sections = [];
  for (const section of sourceSections.slice(0, MAX_GUIDELINE_SECTIONS)) {
    if (!section || typeof section !== 'object') continue;
    const sectionTitle =
      typeof section.title === 'string' ? section.title.trim().slice(0, MAX_GUIDELINE_TITLE) : '';
    const sourceItems = Array.isArray(section.items) ? section.items : [];
    const items = [];
    for (const item of sourceItems.slice(0, MAX_GUIDELINE_ITEMS)) {
      const text = typeof item === 'string' ? item.trim() : '';
      if (text) items.push(text.slice(0, MAX_GUIDELINE_ITEM));
    }
    if (items.length) sections.push({ title: sectionTitle, items });
  }
  if (!sections.length) return null;
  return { title, sections };
}

function parseGuidelines(raw) {
  return normalizeGuidelines(raw);
}

function serializeGuidelines(raw) {
  const normalized = normalizeGuidelines(raw);
  if (!normalized) return null;
  const json = JSON.stringify(normalized);
  return json.length <= MAX_GUIDELINES_BYTES ? json : null;
}

function reanswerFields(row) {
  const count = Math.max(0, Number(row.reanswer_count) || 0);
  return {
    reanswerCount: count,
    reanswersRemaining: Math.max(0, MAX_REANSWERS - count)
  };
}

function mapAnswer(row) {
  return {
    id: row.id,
    question: row.question,
    answer: row.answer,
    guidelines: parseGuidelines(row.guidelines),
    threadId: row.thread_id || null,
    createdAt: row.created_at,
    ...reanswerFields(row)
  };
}

function mapPublicAnswer(row, viewerId) {
  const mine = viewerId != null && Number(row.user_id) === Number(viewerId);
  return {
    id: row.id,
    question: row.question,
    answer: mine ? row.answer : stripGreeting(row.answer),
    author: row.username,
    authorRole: normalizeUserRole(row.author_role),
    mine,
    guidelines: parseGuidelines(row.guidelines),
    threadId: row.thread_id || null,
    createdAt: row.created_at,
    ...reanswerFields(row)
  };
}

const FEED_DEFAULT = 50;
const FEED_MAX = 100;

// Two questions are duplicates when they differ only in punctuation, whitespace
// or letter case ("Why run?!" and " why  RUN " both become "whyrun").
function normalizeQuestionKey(text) {
  return String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

async function findDuplicateAnswer(db, question) {
  const key = normalizeQuestionKey(question);
  if (!key) return null;
  await ensureAnswerSchema(db);

  const { results } = await db
    .prepare('SELECT id, question FROM answers WHERE thread_id IS NULL ORDER BY created_at DESC, id DESC')
    .all();
  const match = (results || []).find((row) => normalizeQuestionKey(row.question) === key);
  if (!match) return null;

  return db
    .prepare(
      `SELECT a.id, a.user_id, a.question, a.answer, a.reanswer_count, a.thread_id, a.created_at, u.username, u.role AS author_role, g.content AS guidelines
       FROM answers a
       JOIN users u ON u.id = a.user_id
       LEFT JOIN answer_guidelines g ON g.answer_id = a.id
       WHERE a.id = ?`
    )
    .bind(match.id)
    .first();
}

// Answers open with a greeting addressed to whoever asked ("Hi Jeremy,").
// The public feed shows the author separately, so drop that line for every
// entry that is not the requester's own.
function stripGreeting(text) {
  const value = String(text || '');
  const lines = value.split('\n');
  // Only the first line, and only when it reads as a greeting on its own
  // ("Hi Jeremy,"), so "His blood pressure is high" is left alone.
  if (lines.length > 1 && /^\s*hi\b[^,\n]{0,40}[,!.?]\s*$/i.test(lines[0])) {
    return lines.slice(1).join('\n').replace(/^\s*\n+/, '').trim();
  }
  return value.trim();
}

async function listPublicQuestions(request, db) {
  const url = new URL(request.url);
  const limit = clampInt(url.searchParams.get('limit'), FEED_DEFAULT, 1, FEED_MAX);
  const offset = clampInt(url.searchParams.get('offset'), 0, 0, Number.MAX_SAFE_INTEGER);

  await ensureAnswerSchema(db);
  const user = await currentUser(request, db);

  const [{ results }, count] = await Promise.all([
    db
      .prepare(
        `SELECT a.id, a.question, a.answer, a.reanswer_count, a.thread_id, a.created_at, a.user_id, u.username, u.role AS author_role, g.content AS guidelines
         FROM answers a
         JOIN users u ON u.id = a.user_id
         LEFT JOIN answer_guidelines g ON g.answer_id = a.id
         WHERE a.thread_id IS NULL
         ORDER BY a.created_at DESC, a.id DESC
         LIMIT ? OFFSET ?`
      )
      .bind(limit, offset)
      .all(),
    db.prepare('SELECT count(*) AS total FROM answers WHERE thread_id IS NULL').first()
  ]);

  return json(200, {
    questions: (results || []).map((row) => mapPublicAnswer(row, user ? user.id : null)),
    total: (count && count.total) || 0,
    limit,
    offset
  });
}

async function lookupQuestion(request, db) {
  const url = new URL(request.url);
  const question = String(url.searchParams.get('question') || '').trim();
  if (!question) return fail(400, 'invalid_question', 'Type a question first.');

  const user = await currentUser(request, db);
  const row = await findDuplicateAnswer(db, question);
  return json(200, { question: row ? mapPublicAnswer(row, user ? user.id : null) : null });
}

function clampInt(value, fallback, min, max) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

async function listAnswers(request, db) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  await ensureAnswerSchema(db);
  const { results } = await db
    .prepare(
      `SELECT a.id, a.question, a.answer, a.reanswer_count, a.thread_id, a.created_at, g.content AS guidelines
       FROM answers a
       LEFT JOIN answer_guidelines g ON g.answer_id = a.id
       WHERE a.user_id = ? AND a.thread_id IS NULL
       ORDER BY a.created_at DESC`
    )
    .bind(user.id)
    .all();

  return json(200, { answers: (results || []).map(mapAnswer) });
}

async function saveAnswer(request, db) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  const body = await readJson(request);
  const question = String(body.question || '').trim();
  const answer = String(body.answer || '').trim();

  if (question.length < 3 || question.length > MAX_QUESTION) {
    return fail(400, 'invalid_question', `A question needs 3 to ${MAX_QUESTION} characters.`);
  }
  if (answer.length < 1 || answer.length > MAX_ANSWER) {
    return fail(400, 'invalid_answer', `An answer needs 1 to ${MAX_ANSWER} characters.`);
  }
  const guidelinesJson = serializeGuidelines(body.guidelines);
  await ensureAnswerSchema(db);

  const duplicate = await findDuplicateAnswer(db, question);
  if (duplicate) {
    return json(200, {
      answer: mapPublicAnswer(duplicate, user.id),
      duplicate: true,
      updated: false
    });
  }

  const now = new Date().toISOString();
  const id = `a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    await db
      .prepare('INSERT INTO answers (id, user_id, question, answer, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(id, user.id, question, answer, now)
      .run();
  } catch (err) {
    // A concurrent request inserted the same question between the check and
    // the insert (or the same user asked it again).
    if (/UNIQUE/i.test(String(err && err.message))) {
      const raced = await findDuplicateAnswer(db, question);
      if (raced) {
        return json(200, {
          answer: mapPublicAnswer(raced, user.id),
          duplicate: true,
          updated: false
        });
      }
    }
    throw err;
  }

  if (guidelinesJson) {
    await db
      .prepare('INSERT INTO answer_guidelines (answer_id, content, created_at) VALUES (?, ?, ?)')
      .bind(id, guidelinesJson, now)
      .run();
  }

  const row = await db
    .prepare(
      `SELECT a.id, a.user_id, a.question, a.answer, a.reanswer_count, a.thread_id, a.created_at, u.username, u.role AS author_role, g.content AS guidelines
       FROM answers a
       JOIN users u ON u.id = a.user_id
       LEFT JOIN answer_guidelines g ON g.answer_id = a.id
       WHERE a.id = ?`
    )
    .bind(id)
    .first();
  return json(201, {
    answer: mapPublicAnswer(row, user.id),
    duplicate: false,
    updated: false
  });
}

async function saveAnswerGuidelines(request, db, id) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  const body = await readJson(request);
  const guidelinesJson = serializeGuidelines(body.guidelines);
  if (!guidelinesJson) {
    return fail(400, 'invalid_guidelines', 'Guidelines are missing or invalid.');
  }

  await ensureAnswerSchema(db);
  const answer = await db.prepare('SELECT id FROM answers WHERE id = ?').bind(id).first();
  if (!answer) return fail(404, 'answer_not_found', 'That question no longer exists.');

  let updated = false;
  const existing = await db
    .prepare('SELECT answer_id FROM answer_guidelines WHERE answer_id = ?')
    .bind(id)
    .first();
  if (!existing) {
    try {
      await db
        .prepare('INSERT INTO answer_guidelines (answer_id, content, created_at) VALUES (?, ?, ?)')
        .bind(id, guidelinesJson, new Date().toISOString())
        .run();
      updated = true;
    } catch (err) {
      const message = String(err && err.message);
      if (/FOREIGN KEY/i.test(message)) {
        return fail(404, 'answer_not_found', 'That question no longer exists.');
      }
      if (!/UNIQUE|PRIMARY KEY/i.test(message)) throw err;
    }
  }

  const row = await db
    .prepare(
      `SELECT a.id, a.user_id, a.question, a.answer, a.reanswer_count, a.thread_id, a.created_at, u.username, u.role AS author_role, g.content AS guidelines
       FROM answers a
       JOIN users u ON u.id = a.user_id
       LEFT JOIN answer_guidelines g ON g.answer_id = a.id
       WHERE a.id = ?`
    )
    .bind(id)
    .first();
  if (!row) return fail(404, 'answer_not_found', 'That question no longer exists.');
  return json(200, { answer: mapPublicAnswer(row, user.id), updated });
}

async function reanswerAnswer(request, db, id) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  const body = await readJson(request);
  const answer = String(body.answer || '').trim();
  if (answer.length < 1 || answer.length > MAX_ANSWER) {
    return fail(400, 'invalid_answer', `An answer needs 1 to ${MAX_ANSWER} characters.`);
  }
  const guidelinesJson = serializeGuidelines(body.guidelines);
  await ensureAnswerSchema(db);

  const existing = await db
    .prepare('SELECT id, user_id, reanswer_count FROM answers WHERE id = ?')
    .bind(id)
    .first();
  if (!existing) return fail(404, 'answer_not_found', 'That question no longer exists.');
  if (Number(existing.user_id) !== Number(user.id)) {
    return fail(403, 'forbidden', 'You can only answer your own questions again.');
  }
  if ((Number(existing.reanswer_count) || 0) >= MAX_REANSWERS) {
    return fail(409, 'reanswer_limit_reached', `This question has already been answered again ${MAX_REANSWERS} times.`);
  }

  const now = new Date().toISOString();
  const updated = await db
    .prepare(
      `UPDATE answers
       SET answer = ?, reanswer_count = reanswer_count + 1
       WHERE id = ? AND user_id = ? AND reanswer_count < ?`
    )
    .bind(answer, id, user.id, MAX_REANSWERS)
    .run();
  if (!updated || !updated.meta || Number(updated.meta.changes) < 1) {
    const still = await db.prepare('SELECT id FROM answers WHERE id = ?').bind(id).first();
    if (!still) return fail(404, 'answer_not_found', 'That question no longer exists.');
    return fail(409, 'reanswer_limit_reached', `This question has already been answered again ${MAX_REANSWERS} times.`);
  }

  if (guidelinesJson) {
    await db
      .prepare(
        `INSERT OR REPLACE INTO answer_guidelines (answer_id, content, created_at)
         VALUES (?, ?, ?)`
      )
      .bind(id, guidelinesJson, now)
      .run();
  } else {
    await db.prepare('DELETE FROM answer_guidelines WHERE answer_id = ?').bind(id).run();
  }

  const row = await db
    .prepare(
      `SELECT a.id, a.user_id, a.question, a.answer, a.reanswer_count, a.thread_id, a.created_at, u.username, u.role AS author_role, g.content AS guidelines
       FROM answers a
       JOIN users u ON u.id = a.user_id
       LEFT JOIN answer_guidelines g ON g.answer_id = a.id
       WHERE a.id = ?`
    )
    .bind(id)
    .first();
  if (!row) return fail(404, 'answer_not_found', 'That question no longer exists.');
  return json(200, { ok: true, updated: true, answer: mapPublicAnswer(row, user.id) });
}

async function listFollowUps(request, db, threadId) {
  await ensureAnswerSchema(db);
  const user = await currentUser(request, db);
  const { results } = await db
    .prepare(
      `SELECT a.id, a.user_id, a.question, a.answer, a.reanswer_count, a.thread_id, a.created_at, u.username, u.role AS author_role, g.content AS guidelines
       FROM answers a
       JOIN users u ON u.id = a.user_id
       LEFT JOIN answer_guidelines g ON g.answer_id = a.id
       WHERE a.thread_id = ?
       ORDER BY a.created_at ASC, a.id ASC`
    )
    .bind(threadId)
    .all();

  return json(200, {
    threadId,
    followUps: (results || []).map((row) => mapPublicAnswer(row, user ? user.id : null))
  });
}

async function saveFollowUp(request, db, threadId) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  const body = await readJson(request);
  const question = String(body.question || '').trim();
  const answer = String(body.answer || '').trim();
  if (question.length < 3 || question.length > MAX_QUESTION) {
    return fail(400, 'invalid_question', `A question needs 3 to ${MAX_QUESTION} characters.`);
  }
  if (answer.length < 1 || answer.length > MAX_ANSWER) {
    return fail(400, 'invalid_answer', `An answer needs 1 to ${MAX_ANSWER} characters.`);
  }
  const guidelinesJson = serializeGuidelines(body.guidelines);
  await ensureAnswerSchema(db);

  if (!ARCHIVE_THREAD_IDS.has(threadId)) {
    const root = await db
      .prepare('SELECT id FROM answers WHERE id = ? AND thread_id IS NULL')
      .bind(threadId)
      .first();
    if (!root) return fail(404, 'answer_not_found', 'That question no longer exists.');
  }

  const now = new Date().toISOString();
  const id = `a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  await db
    .prepare(
      `INSERT INTO answers (id, user_id, question, answer, reanswer_count, thread_id, created_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`
    )
    .bind(id, user.id, question, answer, threadId, now)
    .run();

  if (guidelinesJson) {
    await db
      .prepare('INSERT INTO answer_guidelines (answer_id, content, created_at) VALUES (?, ?, ?)')
      .bind(id, guidelinesJson, now)
      .run();
  }

  const row = await db
    .prepare(
      `SELECT a.id, a.user_id, a.question, a.answer, a.reanswer_count, a.thread_id, a.created_at, u.username, u.role AS author_role, g.content AS guidelines
       FROM answers a
       JOIN users u ON u.id = a.user_id
       LEFT JOIN answer_guidelines g ON g.answer_id = a.id
       WHERE a.id = ?`
    )
    .bind(id)
    .first();
  return json(201, { followUp: mapPublicAnswer(row, user.id) });
}

async function deleteAnswer(request, db, id) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  await ensureAnswerSchema(db);
  const row = await db.prepare('SELECT id, user_id, thread_id FROM answers WHERE id = ?').bind(id).first();
  if (!row) return fail(404, 'answer_not_found', 'That question no longer exists.');
  if (Number(row.user_id) !== Number(user.id)) {
    return fail(403, 'forbidden', 'You can only delete your own questions.');
  }

  if (!row.thread_id) {
    const children = await db.prepare('SELECT id FROM answers WHERE thread_id = ?').bind(id).all();
    for (const child of children.results || []) {
      await db.prepare('DELETE FROM answer_guidelines WHERE answer_id = ?').bind(child.id).run();
    }
    await db.prepare('DELETE FROM answers WHERE thread_id = ?').bind(id).run();
  }
  await db.prepare('DELETE FROM answer_guidelines WHERE answer_id = ?').bind(id).run();
  await db.prepare('DELETE FROM answers WHERE id = ? AND user_id = ?').bind(id, user.id).run();
  return json(200, { ok: true, id });
}

/* ----------------------------------------------------------------- clubs */

const MAX_CLUB_NAME = 80;
const MAX_CLUB_CITY = 80;
const MAX_CLUB_SCHEDULE = 120;
const MAX_CLUB_PLACE = 160;
const MAX_CLUB_BLURB = 600;
const CLUB_LEVELS = ['All levels', 'Beginner friendly', 'Intermediate', 'Advanced'];

function cleanSingleLine(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
}

function cleanMultiline(value) {
  return String(value == null ? '' : value).replace(/\r\n?/g, '\n').trim();
}

const CLUB_ROW_SELECT = `SELECT c.id, c.user_id, c.name, c.mode, c.city, c.level, c.schedule, c.place,
        c.blurb, c.visibility, c.invite_token, c.created_at, u.username, u.role AS author_role,
        (SELECT count(*) FROM club_members m WHERE m.club_id = c.id AND m.status = 'active') AS member_count,
        (SELECT count(*) FROM club_members m WHERE m.club_id = c.id AND m.status = 'pending') AS pending_count,
        vm.role AS my_role, vm.status AS my_status
 FROM clubs c
 JOIN users u ON u.id = c.user_id
 LEFT JOIN club_members vm ON vm.club_id = c.id AND vm.user_id = ?`;

function newClubInviteToken() {
  return randomToken().slice(0, 24);
}

function mapClub(row, viewerId) {
  const online = row.mode === 'online';
  const isOwner = Boolean(viewerId && Number(viewerId) === Number(row.user_id));
  const status = isOwner ? 'active' : row.my_status || null;
  const role = isOwner ? 'owner' : row.my_role || null;
  const active = status === 'active';
  const myRole = active ? role : null;
  const canManage = Boolean(viewerId && active && (myRole === 'owner' || myRole === 'moderator'));
  return {
    id: row.id,
    name: row.name,
    mode: online ? 'online' : 'in_person',
    city: online ? '' : row.city || '',
    level: row.level || 'All levels',
    schedule: row.schedule || '',
    place: row.place || '',
    blurb: row.blurb || '',
    visibility: row.visibility === 'private' ? 'private' : 'public',
    // The share link is only handed back to the club owner.
    inviteToken: isOwner ? row.invite_token || '' : '',
    author: row.username || '',
    authorRole: normalizeUserRole(row.author_role),
    mine: isOwner,
    memberCount: Number(row.member_count) || 0,
    pendingCount: canManage ? Number(row.pending_count) || 0 : 0,
    myRole,
    myStatus: status,
    canManage,
    createdAt: row.created_at
  };
}

function fetchClubRow(db, id, viewerId) {
  return db
    .prepare(`${CLUB_ROW_SELECT} WHERE c.id = ?`)
    .bind(viewerId || 0, id)
    .first();
}

// A club is listed when it is public or when the viewer belongs to it.
const CLUB_LIST_WHERE = `WHERE c.visibility = 'public' OR c.user_id = ? OR vm.status IS NOT NULL`;

async function listClubs(request, db) {
  await ensureClubsSchema(db);
  const user = await currentUser(request, db);
  const viewerId = user ? user.id : 0;
  const { results } = await db
    .prepare(`${CLUB_ROW_SELECT} ${CLUB_LIST_WHERE} ORDER BY c.created_at DESC, c.id DESC LIMIT 500`)
    .bind(viewerId, viewerId)
    .all();
  return json(200, { clubs: (results || []).map((row) => mapClub(row, viewerId)) });
}

function sameInviteToken(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  if (!left || !right || left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

// Members (and the owner) can see a private club; everyone else only with the
// invite token the owner shared.
function canViewClubRow(row, viewerId, invite) {
  if (!row) return false;
  if (row.visibility !== 'private') return true;
  if (viewerId && Number(viewerId) === Number(row.user_id)) return true;
  if (row.my_status) return true;
  return sameInviteToken(invite, row.invite_token);
}

async function getClub(request, db, id) {
  await ensureClubsSchema(db);
  const user = await currentUser(request, db);
  const viewerId = user ? user.id : 0;
  const url = new URL(request.url);
  const invite = cleanSingleLine(url.searchParams.get('invite'));
  const row = await fetchClubRow(db, id, viewerId);
  if (!canViewClubRow(row, viewerId, invite)) {
    return fail(404, 'club_not_found', 'That club is private or no longer exists.');
  }
  const club = mapClub(row, viewerId);
  const invited =
    club.visibility === 'private' && !club.mine && club.myStatus !== 'active' && sameInviteToken(invite, row.invite_token);
  return json(200, { club, invited: Boolean(invited) });
}

async function parseClubInput(body) {
  const name = cleanSingleLine(body.name);
  if (name.length < 3 || name.length > MAX_CLUB_NAME) {
    return { error: { code: 'invalid_club_name', message: `A club name needs 3 to ${MAX_CLUB_NAME} characters.` } };
  }

  const mode = body.mode === 'online' ? 'online' : body.mode === 'in_person' ? 'in_person' : '';
  if (!mode) {
    return { error: { code: 'invalid_club_mode', message: 'Choose whether the club meets in a city or is fully online.' } };
  }

  let city = '';
  if (mode === 'in_person') {
    const rawCity = cleanSingleLine(body.city);
    if (rawCity.length < 2 || rawCity.length > MAX_CLUB_CITY) {
      return {
        error: {
          code: 'invalid_city',
          message: `Enter the city where the club meets (2 to ${MAX_CLUB_CITY} characters), or choose fully online.`
        }
      };
    }
    const resolved = await resolveCityByMap(rawCity);
    if (resolved.error === 'unavailable') {
      return {
        error: {
          status: 503,
          code: 'city_lookup_failed',
          message: 'The map service could not look up that city. Try again in a moment.'
        }
      };
    }
    if (!resolved.city) {
      return {
        error: {
          code: 'invalid_city',
          message: 'Could not find that city on the map. Check the spelling, or choose fully online.'
        }
      };
    }
    city = resolved.city.slice(0, MAX_CLUB_CITY);
    if (city.length < 2) {
      return {
        error: {
          code: 'invalid_city',
          message: 'Could not find that city on the map. Check the spelling, or choose fully online.'
        }
      };
    }
  }

  const level = cleanSingleLine(body.level) || 'All levels';
  if (CLUB_LEVELS.indexOf(level) === -1) {
    return { error: { code: 'invalid_club_level', message: 'Choose one of the listed club levels.' } };
  }

  // Missing input leaves the caller's default in place (public on create,
  // unchanged on update) so older clients keep working.
  const rawVisibility = cleanSingleLine(body.visibility).toLowerCase();
  let visibility = '';
  if (rawVisibility) {
    if (rawVisibility !== 'public' && rawVisibility !== 'private') {
      return { error: { code: 'invalid_visibility', message: 'Choose whether the club is public or private.' } };
    }
    visibility = rawVisibility;
  }

  const schedule = cleanSingleLine(body.schedule);
  if (schedule.length > MAX_CLUB_SCHEDULE) {
    return { error: { code: 'invalid_schedule', message: `Keep the schedule to ${MAX_CLUB_SCHEDULE} characters or fewer.` } };
  }

  const place = cleanSingleLine(body.place);
  if (place.length > MAX_CLUB_PLACE) {
    return { error: { code: 'invalid_place', message: `Keep the meeting place to ${MAX_CLUB_PLACE} characters or fewer.` } };
  }

  const blurb = cleanMultiline(body.blurb);
  if (blurb.length > MAX_CLUB_BLURB) {
    return { error: { code: 'invalid_blurb', message: `Keep the description to ${MAX_CLUB_BLURB} characters or fewer.` } };
  }

  return { club: { name, mode, city, level, schedule, place, blurb, visibility } };
}

async function createClub(request, db) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  const body = await readJson(request);
  const parsed = await parseClubInput(body);
  if (parsed.error) return fail(parsed.error.status || 400, parsed.error.code, parsed.error.message);
  const club = parsed.club;
  // New clubs are public unless the creator picks private.
  const visibility = club.visibility || 'public';
  const inviteToken = newClubInviteToken();

  await ensureClubsSchema(db);
  const now = new Date().toISOString();
  const id = `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  await db
    .prepare(
      `INSERT INTO clubs (id, user_id, name, mode, city, level, schedule, place, blurb, visibility, invite_token, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      user.id,
      club.name,
      club.mode,
      club.city || null,
      club.level,
      club.schedule,
      club.place,
      club.blurb,
      visibility,
      inviteToken,
      now
    )
    .run();
  await db
    .prepare(
      `INSERT INTO club_members (club_id, user_id, role, status, created_at, updated_at)
       VALUES (?, ?, 'owner', 'active', ?, ?)`
    )
    .bind(id, user.id, now, now)
    .run();

  const row = await fetchClubRow(db, id, user.id);
  return json(201, { club: mapClub(row, user.id) });
}

async function updateClub(request, db, id) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  await ensureClubsSchema(db);
  const existing = await db
    .prepare('SELECT id, user_id, visibility, invite_token FROM clubs WHERE id = ?')
    .bind(id)
    .first();
  if (!existing) return fail(404, 'club_not_found', 'That club no longer exists.');
  if (Number(existing.user_id) !== Number(user.id)) {
    return fail(403, 'forbidden', 'You can only edit your own clubs.');
  }

  const body = await readJson(request);
  const parsed = await parseClubInput(body);
  if (parsed.error) return fail(parsed.error.status || 400, parsed.error.code, parsed.error.message);
  const club = parsed.club;
  const visibility = club.visibility || existing.visibility || 'public';
  // Switching to private needs a token; keep the existing one so old share
  // links keep working when the owner flips back and forth.
  let inviteToken = existing.invite_token || '';
  if (!inviteToken) inviteToken = newClubInviteToken();

  await db
    .prepare(
      `UPDATE clubs
       SET name = ?, mode = ?, city = ?, level = ?, schedule = ?, place = ?, blurb = ?,
           visibility = ?, invite_token = ?
       WHERE id = ? AND user_id = ?`
    )
    .bind(
      club.name,
      club.mode,
      club.city || null,
      club.level,
      club.schedule,
      club.place,
      club.blurb,
      visibility,
      inviteToken,
      id,
      user.id
    )
    .run();

  const row = await fetchClubRow(db, id, user.id);
  return json(200, { club: mapClub(row, user.id) });
}

async function deleteClub(request, db, id) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  await ensureClubsSchema(db);
  const existing = await db.prepare('SELECT id, user_id FROM clubs WHERE id = ?').bind(id).first();
  if (!existing) return fail(404, 'club_not_found', 'That club no longer exists.');
  if (Number(existing.user_id) !== Number(user.id)) {
    return fail(403, 'forbidden', 'You can only delete your own clubs.');
  }

  await db.prepare('DELETE FROM club_members WHERE club_id = ?').bind(id).run();
  await db.prepare('DELETE FROM clubs WHERE id = ? AND user_id = ?').bind(id, user.id).run();
  await clearClubNotifications(db, id);
  return json(200, { ok: true, id });
}

async function buildMembersPayload(db, clubId, viewer) {
  const club = await db.prepare('SELECT id, user_id, name FROM clubs WHERE id = ?').bind(clubId).first();
  if (!club) return null;

  const viewerId = viewer ? Number(viewer.id) : 0;
  const isOwner = Boolean(viewerId && Number(viewerId) === Number(club.user_id));
  let myRole = null;
  let myStatus = null;
  if (viewerId) {
    if (isOwner) {
      myRole = 'owner';
      myStatus = 'active';
    } else {
      const membership = await db
        .prepare('SELECT role, status FROM club_members WHERE club_id = ? AND user_id = ?')
        .bind(clubId, viewerId)
        .first();
      if (membership) {
        myRole = membership.role || null;
        myStatus = membership.status || null;
      }
    }
  }
  const active = myStatus === 'active';
  const activeRole = active ? myRole : null;
  const canManage = Boolean(viewerId && active && (myRole === 'owner' || myRole === 'moderator'));

  const [{ results: memberRows }, pendingResult, clubRow] = await Promise.all([
    db
      .prepare(
        `SELECT m.user_id, m.role, m.created_at, u.username, u.role AS account_role
         FROM club_members m
         JOIN users u ON u.id = m.user_id
         WHERE m.club_id = ? AND m.status = 'active'
         ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'moderator' THEN 1 ELSE 2 END, m.created_at, u.username`
      )
      .bind(clubId)
      .all(),
    canManage
      ? db
          .prepare(
            `SELECT m.user_id, m.created_at, u.username, u.role AS account_role
             FROM club_members m
             JOIN users u ON u.id = m.user_id
             WHERE m.club_id = ? AND m.status = 'pending'
             ORDER BY m.created_at, u.username`
          )
          .bind(clubId)
          .all()
      : Promise.resolve({ results: [] }),
    fetchClubRow(db, clubId, viewerId)
  ]);

  return {
    club: clubRow ? mapClub(clubRow, viewerId) : null,
    myRole: activeRole,
    myStatus: myStatus || null,
    canManage,
    isOwner,
    members: (memberRows || []).map((row) => ({
      userId: Number(row.user_id),
      username: row.username,
      accountRole: normalizeUserRole(row.account_role),
      role: row.role,
      isSelf: Boolean(viewerId && Number(row.user_id) === viewerId),
      joinedAt: row.created_at
    })),
    pending: ((pendingResult && pendingResult.results) || []).map((row) => ({
      userId: Number(row.user_id),
      username: row.username,
      accountRole: normalizeUserRole(row.account_role),
      isSelf: Boolean(viewerId && Number(row.user_id) === viewerId),
      requestedAt: row.created_at
    }))
  };
}

/* --------------------------------------------------------- notifications */

function newNotificationId() {
  return 'ntf_' + randomToken().slice(0, 20);
}

function parseNotificationDetails(value) {
  if (!value) return null;
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch (err) {
    return null;
  }
}

function mapNotification(row) {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    details: parseNotificationDetails(row.details),
    read: Boolean(row.read_at),
    createdAt: row.created_at
  };
}

async function createNotification(db, notification) {
  const userId = Number(notification && notification.userId) || 0;
  if (!userId) return;
  const details = notification.details && typeof notification.details === 'object'
    ? JSON.stringify(notification.details)
    : null;
  await ensureNotificationSchema(db);
  await db
    .prepare(
      `INSERT INTO notifications (id, user_id, kind, title, body, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      newNotificationId(),
      userId,
      notification.kind || 'general',
      notification.title,
      notification.body,
      details,
      new Date().toISOString()
    )
    .run();
}

// Notifications are a side effect of club actions, so a failure here must not
// break the join or approval that triggered it.
async function notify(db, notification) {
  try {
    await createNotification(db, notification);
  } catch (err) {
    console.error('[api] notification failed', err && err.message);
  }
}

async function clearJoinRequestNotifications(db, clubId, actorId) {
  try {
    await ensureNotificationSchema(db);
    const { results } = await db
      .prepare("SELECT id, details FROM notifications WHERE kind = 'club_join_request'")
      .all();
    for (const row of results || []) {
      const details = parseNotificationDetails(row.details);
      if (details && details.clubId === clubId && Number(details.actorId) === Number(actorId)) {
        await db.prepare('DELETE FROM notifications WHERE id = ?').bind(row.id).run();
      }
    }
  } catch (err) {
    /* best-effort cleanup */
  }
}

async function clearClubNotifications(db, clubId) {
  try {
    await ensureNotificationSchema(db);
    const { results } = await db.prepare('SELECT id, details FROM notifications').all();
    for (const row of results || []) {
      const details = parseNotificationDetails(row.details);
      if (details && details.clubId === clubId) {
        await db.prepare('DELETE FROM notifications WHERE id = ?').bind(row.id).run();
      }
    }
  } catch (err) {
    /* best-effort cleanup */
  }
}

async function listNotifications(request, db) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');
  await ensureNotificationSchema(db);
  const [{ results }, unread] = await Promise.all([
    db
      .prepare(
        `SELECT id, kind, title, body, details, read_at, created_at
         FROM notifications
         WHERE user_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT 50`
      )
      .bind(user.id)
      .all(),
    db
      .prepare('SELECT count(*) AS count FROM notifications WHERE user_id = ? AND read_at IS NULL')
      .bind(user.id)
      .first()
  ]);
  return json(200, {
    notifications: (results || []).map(mapNotification),
    unreadCount: Number(unread && unread.count) || 0
  });
}

async function markNotificationRead(request, db, id) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');
  await ensureNotificationSchema(db);
  await db
    .prepare('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL')
    .bind(new Date().toISOString(), id, user.id)
    .run();
  return json(200, { ok: true });
}

async function markAllNotificationsRead(request, db) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');
  await ensureNotificationSchema(db);
  await db
    .prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL')
    .bind(new Date().toISOString(), user.id)
    .run();
  return json(200, { ok: true });
}

async function deleteNotification(request, db, id) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');
  await ensureNotificationSchema(db);
  await db
    .prepare('DELETE FROM notifications WHERE id = ? AND user_id = ?')
    .bind(id, user.id)
    .run();
  return json(200, { ok: true, id });
}

async function loadClubForManagement(db, clubId, user) {
  const club = await db.prepare('SELECT id, user_id, name FROM clubs WHERE id = ?').bind(clubId).first();
  if (!club) return { error: fail(404, 'club_not_found', 'That club no longer exists.') };

  const isOwner = Number(club.user_id) === Number(user.id);
  let role = isOwner ? 'owner' : null;
  if (!isOwner) {
    const membership = await db
      .prepare('SELECT role, status FROM club_members WHERE club_id = ? AND user_id = ?')
      .bind(clubId, user.id)
      .first();
    if (membership && membership.status === 'active') role = membership.role;
  }
  if (role !== 'owner' && role !== 'moderator') {
    return { error: fail(403, 'forbidden', 'Only the club owner or a moderator can manage members.') };
  }
  return { club, role };
}

async function getClubMembers(request, db, id) {
  await ensureClubsSchema(db);
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');
  const club = await db.prepare('SELECT id, user_id FROM clubs WHERE id = ?').bind(id).first();
  if (!club) return fail(404, 'club_not_found', 'That club no longer exists.');
  if (Number(club.user_id) !== Number(user.id)) {
    const membership = await db
      .prepare('SELECT status FROM club_members WHERE club_id = ? AND user_id = ?')
      .bind(id, user.id)
      .first();
    if (!membership || membership.status !== 'active') {
      return fail(403, 'forbidden', 'Only club members can view the member list.');
    }
  }
  const payload = await buildMembersPayload(db, id, user);
  if (!payload) return fail(404, 'club_not_found', 'That club no longer exists.');
  return json(200, payload);
}

async function requestJoinClub(request, db, id) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  await ensureClubsSchema(db);
  const club = await db
    .prepare('SELECT id, user_id, name, visibility, invite_token FROM clubs WHERE id = ?')
    .bind(id)
    .first();
  if (!club) return fail(404, 'club_not_found', 'That club no longer exists.');
  if (Number(club.user_id) === Number(user.id)) {
    return fail(400, 'already_owner', 'You already own this club.');
  }

  const existing = await db
    .prepare('SELECT role, status FROM club_members WHERE club_id = ? AND user_id = ?')
    .bind(id, user.id)
    .first();
  if (existing) {
    const payload = await buildMembersPayload(db, id, user);
    const requestPending = existing.status === 'pending';
    return json(200, {
      ok: true,
      requestPending,
      alreadyMember: !requestPending,
      ...payload,
      ...(requestPending ? { members: [], pending: [] } : {})
    });
  }

  // Private clubs are invite-only: the owner shares a link carrying the token.
  const isPrivate = club.visibility === 'private';
  const body = await readJson(request);
  const invite = cleanSingleLine(body.invite);
  let invited = false;
  if (isPrivate) {
    if (!sameInviteToken(invite, club.invite_token)) {
      return fail(
        403,
        'invite_required',
        'This is a private club. Ask the club owner for an invite link to join.'
      );
    }
    invited = true;
  }

  // Official sample clubs have no human moderator, so they approve instantly;
  // a private club's invite link already comes from the owner.
  const autoApprove = invited || OFFICIAL_CLUB_IDS.indexOf(id) !== -1;
  const now = new Date().toISOString();
  let inserted = false;
  try {
    await db
      .prepare(
        `INSERT INTO club_members (club_id, user_id, role, status, created_at, updated_at)
         VALUES (?, ?, 'member', ?, ?, ?)`
      )
      .bind(id, user.id, autoApprove ? 'active' : 'pending', now, now)
      .run();
    inserted = true;
  } catch (err) {
    if (!/UNIQUE|PRIMARY/i.test(String(err && err.message))) throw err;
  }
  if (inserted) {
    if (autoApprove) {
      await notify(db, {
        userId: user.id,
        kind: 'club_join_approved',
        title: 'You joined a club',
        body: 'You joined ' + club.name + '.',
        details: { type: 'club', clubId: id, clubName: club.name }
      });
    } else {
      await notify(db, {
        userId: club.user_id,
        kind: 'club_join_request',
        title: 'New join request',
        body: user.username + ' asked to join ' + club.name + '.',
        details: {
          type: 'club_review',
          clubId: id,
          clubName: club.name,
          actorId: user.id,
          actorName: user.username
        }
      });
    }
  }
  const payload = await buildMembersPayload(db, id, user);
  return json(201, {
    ok: true,
    requestPending: !autoApprove,
    autoApproved: autoApprove,
    ...payload,
    ...(!autoApprove ? { members: [], pending: [] } : {})
  });
}

async function leaveClub(request, db, id) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  await ensureClubsSchema(db);
  const club = await db.prepare('SELECT id, user_id, name FROM clubs WHERE id = ?').bind(id).first();
  if (!club) return fail(404, 'club_not_found', 'That club no longer exists.');
  if (Number(club.user_id) === Number(user.id)) {
    return fail(400, 'owner_cannot_leave', 'The club owner cannot leave. Delete the club instead.');
  }

  const existing = await db
    .prepare('SELECT role, status FROM club_members WHERE club_id = ? AND user_id = ?')
    .bind(id, user.id)
    .first();
  if (!existing) return fail(404, 'membership_not_found', 'You are not a member of this club.');

  await db.prepare('DELETE FROM club_members WHERE club_id = ? AND user_id = ?').bind(id, user.id).run();
  if (existing.status === 'pending') {
    await clearJoinRequestNotifications(db, id, user.id);
  } else {
    await notify(db, {
      userId: club.user_id,
      kind: 'club_member_left',
      title: 'Member left club',
      body: user.username + ' left ' + club.name + '.',
      details: { type: 'club_members', clubId: id, clubName: club.name }
    });
  }
  const row = await fetchClubRow(db, id, user.id);
  return json(200, {
    ok: true,
    left: existing.status === 'active',
    cancelled: existing.status === 'pending',
    club: row ? mapClub(row, user.id) : null
  });
}

async function approveClubMember(request, db, id, memberId) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  await ensureClubsSchema(db);
  const access = await loadClubForManagement(db, id, user);
  if (access.error) return access.error;

  const targetId = Number(memberId);
  const target = await db
    .prepare('SELECT user_id, role, status FROM club_members WHERE club_id = ? AND user_id = ?')
    .bind(id, targetId)
    .first();
  if (!target) return fail(404, 'request_not_found', 'That join request was not found.');
  if (Number(target.user_id) === Number(access.club.user_id)) {
    return fail(403, 'owner_role_fixed', 'The club owner does not need approval.');
  }

  if (target.status === 'pending') {
    await db
      .prepare(
        `UPDATE club_members SET status = 'active', role = 'member', updated_at = ?
         WHERE club_id = ? AND user_id = ? AND status = 'pending'`
      )
      .bind(new Date().toISOString(), id, targetId)
      .run();
    await clearJoinRequestNotifications(db, id, targetId);
    await notify(db, {
      userId: target.user_id,
      kind: 'club_join_approved',
      title: 'Join request approved',
      body: 'Your request to join ' + access.club.name + ' was approved — you are now a member.',
      details: { type: 'club', clubId: id, clubName: access.club.name }
    });
  }
  const payload = await buildMembersPayload(db, id, user);
  return json(200, { ok: true, ...payload });
}

async function updateClubMemberRole(request, db, id, memberId) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  await ensureClubsSchema(db);
  const access = await loadClubForManagement(db, id, user);
  if (access.error) return access.error;

  const targetId = Number(memberId);
  if (Number(access.club.user_id) === targetId) {
    return fail(403, 'owner_role_fixed', 'The owner role cannot be changed.');
  }
  const target = await db
    .prepare('SELECT user_id, role, status FROM club_members WHERE club_id = ? AND user_id = ?')
    .bind(id, targetId)
    .first();
  if (!target || target.status !== 'active') {
    return fail(404, 'member_not_found', 'That member was not found.');
  }

  const body = await readJson(request);
  const role = body.role === 'moderator' ? 'moderator' : body.role === 'member' ? 'member' : '';
  if (!role) return fail(400, 'invalid_role', 'Role must be member or moderator.');

  if (target.role !== role) {
    await db
      .prepare('UPDATE club_members SET role = ?, updated_at = ? WHERE club_id = ? AND user_id = ?')
      .bind(role, new Date().toISOString(), id, targetId)
      .run();
  }
  const payload = await buildMembersPayload(db, id, user);
  return json(200, { ok: true, ...payload });
}

async function removeClubMember(request, db, id, memberId) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  await ensureClubsSchema(db);
  const access = await loadClubForManagement(db, id, user);
  if (access.error) return access.error;

  const targetId = Number(memberId);
  if (Number(access.club.user_id) === targetId) {
    return fail(403, 'owner_cannot_be_removed', 'The club owner cannot be removed.');
  }
  const target = await db
    .prepare('SELECT user_id, role, status FROM club_members WHERE club_id = ? AND user_id = ?')
    .bind(id, targetId)
    .first();
  if (!target) return fail(404, 'member_not_found', 'That member or request was not found.');

  await db.prepare('DELETE FROM club_members WHERE club_id = ? AND user_id = ?').bind(id, targetId).run();
  if (target.status === 'pending') {
    await clearJoinRequestNotifications(db, id, targetId);
    await notify(db, {
      userId: target.user_id,
      kind: 'club_join_rejected',
      title: 'Join request declined',
      body: 'Your request to join ' + access.club.name + ' was declined.',
      details: { type: 'club', clubId: id, clubName: access.club.name }
    });
  } else {
    await notify(db, {
      userId: target.user_id,
      kind: 'club_member_removed',
      title: 'Removed from club',
      body: 'You were removed from ' + access.club.name + '.',
      details: null
    });
  }
  const payload = await buildMembersPayload(db, id, user);
  return json(200, {
    ok: true,
    removed: target.status === 'active',
    rejected: target.status === 'pending',
    ...payload
  });
}

/* ---------------------------------------------------------- geolocation */

const GEOCODE_TIMEOUT_MS = 5500;
const BIGDATACLOUD_REVERSE = 'https://api.bigdatacloud.net/data/reverse-geocode-client';
const PHOTON_REVERSE = 'https://photon.komoot.io/reverse';
const PHOTON_SEARCH = 'https://photon.komoot.io/api';
const NOMINATIM_SEARCH = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_HEADERS = {
  Accept: 'application/json',
  'User-Agent': 'AskDrMartin/1.0 (club city lookup)'
};
const CITY_LOOKUP_CACHE_MAX = 200;
const cityLookupCache = new Map();

async function fetchJsonWithTimeout(endpoint, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEOCODE_TIMEOUT_MS);
  try {
    const response = await fetch(endpoint, { ...options, signal: controller.signal });
    if (!response.ok) return null;
    return await response.json();
  } catch (err) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchReverseCity(lat, lon, localityLanguage) {
  const endpoint =
    `${BIGDATACLOUD_REVERSE}?latitude=${encodeURIComponent(lat)}` +
    `&longitude=${encodeURIComponent(lon)}` +
    `&localityLanguage=${encodeURIComponent(localityLanguage)}`;
  const payload = await fetchJsonWithTimeout(endpoint, { headers: { Accept: 'application/json' } });
  return cleanSingleLine(payload && (payload.city || payload.locality)).slice(0, MAX_CLUB_CITY);
}

async function fetchPhotonCity(lat, lon) {
  const endpoint =
    `${PHOTON_REVERSE}?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&lang=en`;
  const payload = await fetchJsonWithTimeout(endpoint, { headers: { Accept: 'application/json' } });
  const feature = payload && Array.isArray(payload.features) ? payload.features[0] : null;
  const props = feature && feature.properties ? feature.properties : null;
  return cleanSingleLine(props && (props.city || props.name || props.locality || props.district)).slice(0, MAX_CLUB_CITY);
}

function forwardCityName(props) {
  return cleanSingleLine(props && (props.name || props.city || props.state)).slice(0, MAX_CLUB_CITY);
}

function simpleCityKey(value) {
  var text = cleanSingleLine(value).toLowerCase();
  try {
    text = text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  } catch (err) {
    /* ignore */
  }
  return text.replace(/[^a-z0-9]+/g, '');
}

function chooseStandardCity(forwardCity, reversedCity) {
  const forward = cleanSingleLine(forwardCity);
  const reversed = cleanSingleLine(reversedCity);
  if (!forward) return reversed;
  if (!reversed) return forward;
  const fk = simpleCityKey(forward);
  const rk = simpleCityKey(reversed);
  if (fk && rk && fk !== rk && (fk.indexOf(rk) !== -1 || rk.indexOf(fk) !== -1)) {
    return forward.length <= reversed.length ? forward : reversed;
  }
  return reversed;
}

async function fetchPhotonForwardPlace(query) {
  const endpoint =
    `${PHOTON_SEARCH}?q=${encodeURIComponent(query)}&lang=en&limit=5&osm_tag=place`;
  const payload = await fetchJsonWithTimeout(endpoint, { headers: { Accept: 'application/json' } });
  if (!payload || !Array.isArray(payload.features)) return null;
  const feature = payload.features.find(function (item) {
    return item && item.geometry && Array.isArray(item.geometry.coordinates) && item.geometry.coordinates.length >= 2;
  });
  if (!feature) return { notFound: true };
  const lon = Number(feature.geometry.coordinates[0]);
  const lat = Number(feature.geometry.coordinates[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { notFound: true };
  return { lat, lon, city: forwardCityName(feature.properties || {}) };
}

async function fetchNominatimForwardPlace(query) {
  const endpoint =
    `${NOMINATIM_SEARCH}?q=${encodeURIComponent(query)}&format=jsonv2&limit=1` +
    '&addressdetails=1&accept-language=en';
  const payload = await fetchJsonWithTimeout(endpoint, { headers: NOMINATIM_HEADERS });
  if (!Array.isArray(payload)) return null;
  if (!payload.length) return { notFound: true };
  const first = payload[0] || {};
  const lat = Number(first.lat);
  const lon = Number(first.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { notFound: true };
  const address = first.address || {};
  const city = cleanSingleLine(
    address.city || address.town || address.municipality || address.village ||
    first.name || address.state || first.display_name || ''
  ).slice(0, MAX_CLUB_CITY);
  return { lat, lon, city };
}

async function fetchPhotonReverseCity(lat, lon) {
  const endpoint =
    `${PHOTON_REVERSE}?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&lang=en`;
  const payload = await fetchJsonWithTimeout(endpoint, { headers: { Accept: 'application/json' } });
  const feature = payload && Array.isArray(payload.features) ? payload.features[0] : null;
  const props = feature && feature.properties ? feature.properties : null;
  return cleanSingleLine(props && (props.city || props.name || props.locality || props.state)).slice(0, MAX_CLUB_CITY);
}

function rememberCityLookup(keys, result) {
  for (const key of keys) {
    if (!key || cityLookupCache.has(key)) continue;
    cityLookupCache.set(key, result);
  }
  while (cityLookupCache.size > CITY_LOOKUP_CACHE_MAX) {
    const oldest = cityLookupCache.keys().next().value;
    cityLookupCache.delete(oldest);
  }
}

async function resolveCityByMap(rawCity) {
  const query = cleanSingleLine(rawCity).slice(0, MAX_CLUB_CITY);
  if (query.length < 2) return { error: 'invalid' };

  const cacheKey = query.toLowerCase();
  if (cityLookupCache.has(cacheKey)) return cityLookupCache.get(cacheKey);

  let place = await fetchPhotonForwardPlace(query);
  if (!place) place = await fetchNominatimForwardPlace(query);
  if (!place) return { error: 'unavailable' };
  if (place.notFound) return { error: 'not_found' };

  let reversedCity = '';
  if (Number.isFinite(place.lat) && Number.isFinite(place.lon)) {
    reversedCity = await fetchPhotonReverseCity(place.lat, place.lon);
    if (!reversedCity) reversedCity = await fetchReverseCity(place.lat, place.lon, 'en');
  }
  let city = cleanSingleLine(chooseStandardCity(place.city, reversedCity)).slice(0, MAX_CLUB_CITY);
  if (!city) return { error: 'not_found' };

  const result = {
    city,
    cityEn: city,
    lat: place.lat,
    lon: place.lon
  };
  rememberCityLookup([cacheKey, city.toLowerCase()], result);
  return result;
}

async function geocodeCity(request) {
  const url = new URL(request.url);
  const query = cleanSingleLine(url.searchParams.get('city') || '').slice(0, MAX_CLUB_CITY);
  if (query.length < 2) {
    return fail(400, 'invalid_city', `Enter a city name (2 to ${MAX_CLUB_CITY} characters).`);
  }
  const resolved = await resolveCityByMap(query);
  if (resolved.error === 'unavailable') {
    return fail(503, 'city_lookup_failed', 'The map service could not look up that city. Try again in a moment.');
  }
  if (!resolved.city) {
    return fail(404, 'city_not_found', 'Could not find that city on the map. Check the spelling.');
  }
  return json(200, {
    city: resolved.city,
    cityEn: resolved.cityEn || resolved.city,
    lat: resolved.lat,
    lon: resolved.lon
  });
}

async function reverseGeocode(request) {
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get('lat'));
  const lon = Number(url.searchParams.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return fail(400, 'invalid_coordinates', 'Provide a valid latitude and longitude.');
  }

  const requested = String(url.searchParams.get('lang') || 'en').trim();
  const lang = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/.test(requested) ? requested : 'en';
  let city = await fetchReverseCity(lat, lon, lang);
  let cityEn = /^en\b/i.test(lang) ? city : await fetchReverseCity(lat, lon, 'en');
  if (!city || !cityEn) {
    const fallback = await fetchPhotonCity(lat, lon);
    if (fallback) {
      if (!city) city = fallback;
      if (!cityEn) cityEn = fallback;
    }
  }
  return json(200, { city, cityEn: cityEn || city });
}

/* ---------------------------------------------------------- soul entries */

const MAX_SOUL_TITLE = 120;
const MAX_SOUL_CONTENT = 4000;

function mapSoulEntry(row, viewerId) {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    author: row.username || '',
    authorRole: normalizeUserRole(row.author_role),
    mine: Boolean(viewerId && Number(viewerId) === Number(row.user_id)),
    createdAt: row.created_at
  };
}

async function listSoulEntries(request, db) {
  await ensureSoulSchema(db);
  const user = await currentUser(request, db);
  const viewerId = user ? user.id : 0;
  const { results } = await db
    .prepare(
      `SELECT e.id, e.user_id, e.title, e.content, e.created_at, u.username, u.role AS author_role
       FROM soul_entries e
       JOIN users u ON u.id = e.user_id
       ORDER BY e.created_at DESC, e.id DESC
       LIMIT 500`
    )
    .all();
  return json(200, { entries: (results || []).map((row) => mapSoulEntry(row, viewerId)) });
}

function parseSoulInput(body) {
  const title = cleanSingleLine(body.title);
  const content = cleanMultiline(body.content);

  if (!title) return { error: { code: 'invalid_soul_title', message: 'Enter a tag for your entry.' } };
  if (title.length > MAX_SOUL_TITLE) {
    return {
      error: {
        code: 'invalid_soul_title',
        message: `Keep the tag to ${MAX_SOUL_TITLE} characters or fewer.`
      }
    };
  }
  if (!content) return { error: { code: 'invalid_soul_content', message: 'Write some content for your entry.' } };
  if (content.length > MAX_SOUL_CONTENT) {
    return {
      error: {
        code: 'invalid_soul_content',
        message: `Keep the content to ${MAX_SOUL_CONTENT} characters or fewer.`
      }
    };
  }
  return { title, content };
}

async function createSoulEntry(request, db) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  const body = await readJson(request);
  const parsed = parseSoulInput(body);
  if (parsed.error) return fail(400, parsed.error.code, parsed.error.message);

  await ensureSoulSchema(db);
  const now = new Date().toISOString();
  const id = `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  await db
    .prepare('INSERT INTO soul_entries (id, user_id, title, content, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, user.id, parsed.title, parsed.content, now)
    .run();

  return json(201, {
    entry: {
      id,
      title: parsed.title,
      content: parsed.content,
      author: user.username,
      authorRole: normalizeUserRole(user.role),
      mine: true,
      createdAt: now
    }
  });
}

async function updateSoulEntry(request, db, id) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  await ensureSoulSchema(db);
  const existing = await db
    .prepare('SELECT id, user_id, created_at FROM soul_entries WHERE id = ?')
    .bind(id)
    .first();
  if (!existing) return fail(404, 'soul_entry_not_found', 'That entry no longer exists.');
  if (Number(existing.user_id) !== Number(user.id)) {
    return fail(403, 'forbidden', 'You can only edit your own entries.');
  }

  const body = await readJson(request);
  const parsed = parseSoulInput(body);
  if (parsed.error) return fail(400, parsed.error.code, parsed.error.message);

  await db
    .prepare('UPDATE soul_entries SET title = ?, content = ? WHERE id = ? AND user_id = ?')
    .bind(parsed.title, parsed.content, id, user.id)
    .run();

  return json(200, {
    entry: {
      id,
      title: parsed.title,
      content: parsed.content,
      author: user.username,
      authorRole: normalizeUserRole(user.role),
      mine: true,
      createdAt: existing.created_at
    }
  });
}

async function deleteSoulEntry(request, db, id) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  await ensureSoulSchema(db);
  const existing = await db.prepare('SELECT id, user_id FROM soul_entries WHERE id = ?').bind(id).first();
  if (!existing) return fail(404, 'soul_entry_not_found', 'That entry no longer exists.');
  if (Number(existing.user_id) !== Number(user.id)) {
    return fail(403, 'forbidden', 'You can only delete your own entries.');
  }

  await db.prepare('DELETE FROM soul_entries WHERE id = ? AND user_id = ?').bind(id, user.id).run();
  return json(200, { ok: true, id });
}

/* ------------------------------------------------------------------ news */

const MAX_NEWS_TITLE = 200;
const MAX_NEWS_BODY = 12000;
const NEWS_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function normalizeNewsDate(value) {
  const raw = cleanSingleLine(value);
  if (!raw) return new Date().toISOString().slice(0, 10);
  if (!NEWS_DATE_RE.test(raw)) return '';
  const parsed = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== raw) return '';
  return raw;
}

function mapNewsArticle(row) {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    date: row.date,
    createdAt: row.created_at
  };
}

async function listNews(request, db) {
  await ensureNewsSchema(db);
  const { results } = await db
    .prepare(
      `SELECT id, title, body, date, created_at
       FROM news
       ORDER BY date DESC, created_at DESC, id DESC
       LIMIT 500`
    )
    .all();
  return json(200, { news: (results || []).map(mapNewsArticle) });
}

function parseNewsInput(body) {
  const title = cleanSingleLine(body.title);
  if (!title) return { error: { code: 'invalid_news_title', message: 'Enter a title for the news article.' } };
  if (title.length > MAX_NEWS_TITLE) {
    return {
      error: {
        code: 'invalid_news_title',
        message: `Keep the title to ${MAX_NEWS_TITLE} characters or fewer.`
      }
    };
  }
  const content = cleanMultiline(body.body);
  if (!content) return { error: { code: 'invalid_news_body', message: 'Write the news article content.' } };
  if (content.length > MAX_NEWS_BODY) {
    return {
      error: {
        code: 'invalid_news_body',
        message: `Keep the article to ${MAX_NEWS_BODY} characters or fewer.`
      }
    };
  }
  const date = normalizeNewsDate(body.date);
  if (!date) return { error: { code: 'invalid_news_date', message: 'Choose a valid date for the article.' } };
  return { title, content, date };
}

async function createNews(request, db) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');
  if (!isAdminRole(user.role)) {
    return fail(403, 'forbidden', 'Only administrators and the Owner can add news articles.');
  }

  const body = await readJson(request);
  const parsed = parseNewsInput(body);
  if (parsed.error) return fail(400, parsed.error.code, parsed.error.message);

  await ensureNewsSchema(db);
  const now = new Date().toISOString();
  const id = `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  await db
    .prepare(
      `INSERT INTO news (id, created_by, title, body, date, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(id, user.id, parsed.title, parsed.content, parsed.date, now)
    .run();

  return json(201, {
    article: {
      id,
      title: parsed.title,
      body: parsed.content,
      date: parsed.date,
      createdAt: now
    }
  });
}

/* --------------------------------------------------------------- settings */

const MAX_BASE_URL = 300;
const MAX_MODEL = 120;
const MAX_API_KEY = 400;

async function getSettings(request, db, secret) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  const row = await db
    .prepare('SELECT base_url, model, api_key FROM user_settings WHERE user_id = ?')
    .bind(user.id)
    .first();

  if (!row) return json(200, { settings: null, encrypted: Boolean(secret) });

  return json(200, {
    settings: {
      baseUrl: row.base_url,
      model: row.model,
      apiKey: await decryptSecret(row.api_key, secret)
    },
    encrypted: Boolean(secret)
  });
}

async function saveSettings(request, db, secret) {
  const user = await currentUser(request, db);
  if (!user) return fail(401, 'invalid_session', 'Please log in again.');

  const body = await readJson(request);
  const baseUrl = String(body.baseUrl || '').trim().replace(/\/+$/, '');
  const model = String(body.model || '').trim();
  const apiKey = String(body.apiKey || '').trim();

  if (!/^https?:\/\/[^\s]+$/i.test(baseUrl) || baseUrl.length > MAX_BASE_URL) {
    return fail(400, 'invalid_base_url', 'Enter a full endpoint URL starting with http:// or https://.');
  }
  if (!model || model.length > MAX_MODEL) {
    return fail(400, 'invalid_model', 'Enter the model name your endpoint expects.');
  }
  if (apiKey.length > MAX_API_KEY) {
    return fail(400, 'invalid_api_key', 'That API key is too long.');
  }

  const now = new Date().toISOString();
  const storedKey = await encryptSecret(apiKey, secret);

  await db
    .prepare(
      `INSERT INTO user_settings (user_id, base_url, model, api_key, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         base_url = excluded.base_url,
         model = excluded.model,
         api_key = excluded.api_key,
         updated_at = excluded.updated_at`
    )
    .bind(user.id, baseUrl, model, storedKey, now)
    .run();

  return json(200, { settings: { baseUrl, model, apiKey }, encrypted: Boolean(secret) });
}

/* ------------------------------------------------------- login throttling */

function isThrottled(key) {
  const entry = loginFailures.get(key);
  if (!entry) return false;
  if (Date.now() - entry.firstAt > LOGIN_WINDOW_MS) {
    loginFailures.delete(key);
    return false;
  }
  return entry.count >= LOGIN_MAX_FAILURES;
}

function noteFailure(key) {
  const entry = loginFailures.get(key);
  if (!entry || Date.now() - entry.firstAt > LOGIN_WINDOW_MS) {
    loginFailures.set(key, { count: 1, firstAt: Date.now() });
    return;
  }
  entry.count += 1;
}
