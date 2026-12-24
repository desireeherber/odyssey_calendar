const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const dataDir = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(process.env.DB_PATH || path.join(dataDir, 'calendar.db'));
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_plain TEXT,
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT '#b87333'
);
CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  category_id INTEGER NOT NULL REFERENCES categories(id),
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  day INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  editable_by_all INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  sess TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_entries_date ON entries (year, month, day);
`);

// Migration for databases created before the User Registry stored readable
// passwords: add the column if it is missing. Existing rows keep NULL, which
// the registry displays as "—" until the password is next set.
const userColumns = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userColumns.includes('password_plain')) {
  db.exec('ALTER TABLE users ADD COLUMN password_plain TEXT');
}

// Migration for databases created before per-entry sharing existed.
const entryColumns = db.prepare('PRAGMA table_info(entries)').all().map((c) => c.name);
if (!entryColumns.includes('editable_by_all')) {
  db.exec('ALTER TABLE entries ADD COLUMN editable_by_all INTEGER NOT NULL DEFAULT 0');
}

const DEFAULT_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function getMonthNames() {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('month_names');
  if (row) {
    try {
      const parsed = JSON.parse(row.value);
      if (Array.isArray(parsed) && parsed.length === 12 && parsed.every((n) => typeof n === 'string')) {
        return parsed;
      }
    } catch {
      // fall through to defaults
    }
  }
  return [...DEFAULT_MONTHS];
}

function setMonthNames(names) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run('month_names', JSON.stringify(names));
}

if (!db.prepare('SELECT value FROM settings WHERE key = ?').get('month_names')) {
  setMonthNames(DEFAULT_MONTHS);
}

const DEFAULT_CATEGORIES = [
  ['Story Event', '#40e0d0'],              // turquoise blue
  ['Setting Event', '#191970'],            // dark blue
  ['Session Event', '#228b22'],            // green
  ['Character Event', '#a63328'],          // red
  ['Quest Event', '#ffd700'],              // gold-yellow
  ['Followers General Event', '#d8bfd8'],  // light purple
  ['Follower Personal Event', '#fadadd'],  // pale pink
];

if (db.prepare('SELECT COUNT(*) AS n FROM categories').get().n === 0) {
  const insertCategory = db.prepare('INSERT INTO categories (name, color) VALUES (?, ?)');
  db.transaction(() => {
    for (const [name, color] of DEFAULT_CATEGORIES) insertCategory.run(name, color);
  })();
}

if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0) {
  const username = process.env.ADMIN_USERNAME || 'dm';
  const password = process.env.ADMIN_PASSWORD || 'changeme';
  db.prepare('INSERT INTO users (username, password_hash, password_plain, is_admin) VALUES (?, ?, ?, 1)')
    .run(username, bcrypt.hashSync(password, 10), password);
  console.log(`Seeded initial admin account "${username}" (set ADMIN_USERNAME/ADMIN_PASSWORD before first run to change this).`);
}

module.exports = { db, getMonthNames, setMonthNames, DEFAULT_MONTHS, DEFAULT_CATEGORIES };
