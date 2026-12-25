require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const { db, getMonthNames, setMonthNames, getWeekdayNames, setWeekdayNames, getCurrentDate, setCurrentDate } = require('./db');
const { cleanHtml, plainText } = require('./sanitize');
const createStore = require('./session-store');

const app = express();
const PORT = Number(process.env.PORT || 8472);
const DAYS_PER_MONTH = 30;
const MONTHS_PER_YEAR = 12;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  store: createStore(session, db),
  secret: process.env.SESSION_SECRET || 'dev-only-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 7 * 24 * 3600 * 1000,
    secure: process.env.COOKIE_SECURE === '1',
  },
}));

app.use((req, res, next) => {
  if (!req.session.csrf) req.session.csrf = crypto.randomUUID();
  res.locals.csrf = req.session.csrf;
  if (req.method === 'POST' && (!req.body._csrf || req.body._csrf !== req.session.csrf)) {
    return res.status(403).send('Invalid CSRF token. Go back, reload the page and try again.');
  }
  next();
});

app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  res.locals.msg = typeof req.query.msg === 'string' ? req.query.msg : null;
  next();
});

function requireAuth(req, res, next) {
  if (!req.session.user) return res.redirect('/login');
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session.user || !req.session.user.is_admin) {
    return res.status(403).send('Admins only.');
  }
  next();
}

// Admins and bookkeepers may create entry types; bookkeepers get their own
// page for this since the admin panel stays admin-only.
function requireEntryTypeManager(req, res, next) {
  if (!req.session.user) return res.redirect('/login');
  if (!req.session.user.is_admin && !req.session.user.is_bookkeeper) {
    return res.status(403).send('Only admins and bookkeepers can create entry types.');
  }
  next();
}

function validateCategoryInput(body) {
  const name = String(body.name || '').trim().slice(0, 60);
  const color = String(body.color || '');
  if (!name) return { error: 'Entry type name is required.' };
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) return { error: 'Color must be a hex value like #b87333.' };
  return { name, color };
}

function intIn(value, min, max) {
  const n = Number.parseInt(value, 10);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

function parseDateQuery(query) {
  const now = new Date();
  let year = intIn(query.year, -1000000, 1000000);
  let month = intIn(query.month, 1, MONTHS_PER_YEAR);
  if (year === null) year = now.getFullYear();
  if (month === null) month = now.getMonth() + 1;
  return { year, month };
}

// After saving/deleting an entry, return to the calendar for that date.
// Without an explicit view parameter, logged-in users land in the view they
// used last (view memory), with the entry's month/week in focus.
function calendarUrl(year, month, day) {
  return `/?year=${year}&month=${month}&day=${day}`;
}

function loadEntry(id) {
  return db.prepare(`
    SELECT e.*, c.name AS category_name, c.color AS category_color, u.username AS author
    FROM entries e
    JOIN categories c ON c.id = e.category_id
    JOIN users u ON u.id = e.user_id
    WHERE e.id = ?
  `).get(id);
}

function nextEntryOrder(year, month, day) {
  return db.prepare(`
    SELECT COALESCE(MAX(entry_order), -1) + 1 AS next
    FROM entries WHERE year = ? AND month = ? AND day = ?
  `).get(year, month, day).next;
}

function canEditEntry(user, entry) {
  return user.is_admin || user.is_bookkeeper || entry.user_id === user.id || !!entry.editable_by_all;
}

function canDeleteEntry(user, entry) {
  return user.is_admin || user.is_bookkeeper || entry.user_id === user.id;
}

function canChangeSharing(user, entry) {
  return user.is_admin || entry.user_id === user.id;
}

// Custom calendar arithmetic: every year has 12 months of 30 days,
// so a date maps to a serial day number and back without edge cases.
function toSerial(year, month, day) {
  return year * 360 + (month - 1) * 30 + (day - 1);
}

function fromSerial(serial) {
  const year = Math.floor(serial / 360);
  const rem = serial - year * 360;
  const month = Math.floor(rem / 30) + 1;
  const day = (rem % 30) + 1;
  return { year, month, day };
}

function addDays(date, n) {
  return fromSerial(toSerial(date.year, date.month, date.day) + n);
}

function addMonths(date, n) {
  const total = date.year * 12 + (date.month - 1) + n;
  const year = Math.floor(total / 12);
  return { year, month: total - year * 12 + 1, day: date.day };
}

// Weekdays run in one continuous 7-day cycle across the whole calendar:
// serial day 0 (year 0, month 1, day 1) is the first weekday (Monday), so the
// weekday of any date is simply its serial day number modulo 7. Months no
// longer restart the week - day 1 of a month continues the weekday sequence.
function weekdayIndex(date) {
  const serial = toSerial(date.year, date.month, date.day);
  return ((serial % 7) + 7) % 7;
}

// "Today" is the admin-configured current date, not the server's real clock.
function todayDate() {
  return getCurrentDate();
}

function urlFor(view, date) {
  return `/?view=${view}&year=${date.year}&month=${date.month}&day=${date.day}`;
}

function getEntriesBetween(startSerial, endSerial, includeHidden) {
  return db.prepare(`
    SELECT e.*, c.name AS category_name, c.color AS category_color, u.username AS author,
      (e.year * 360 + (e.month - 1) * 30 + (e.day - 1)) AS serial
    FROM entries e
    JOIN categories c ON c.id = e.category_id
    JOIN users u ON u.id = e.user_id
    WHERE (e.year * 360 + (e.month - 1) * 30 + (e.day - 1)) BETWEEN ? AND ?
      AND (e.admin_only = 0 OR ? = 1)
    ORDER BY serial, e.entry_order, e.id
  `).all(startSerial, endSerial, includeHidden ? 1 : 0);
}

function buildMonth(year, month, monthNames, today, includeHidden) {
  const start = toSerial(year, month, 1);
  const entries = getEntriesBetween(start, start + DAYS_PER_MONTH - 1, includeHidden);
  const byDay = new Map();
  for (const entry of entries) {
    if (!byDay.has(entry.day)) byDay.set(entry.day, []);
    byDay.get(entry.day).push(entry);
  }
  const leading = weekdayIndex({ year, month, day: 1 });
  const days = [];
  for (let d = 1; d <= DAYS_PER_MONTH; d++) {
    days.push({
      day: d,
      seventh: (leading + d - 1) % 7 === 6,
      isToday: d === today.day && month === today.month && year === today.year,
      entries: byDay.get(d) || [],
    });
  }
  return {
    year,
    month,
    name: monthNames[month - 1],
    days,
    leading,
    fillers: (7 - ((leading + DAYS_PER_MONTH) % 7)) % 7,
  };
}

// ---------- Auth ----------

app.get('/login', (req, res) => {
  if (req.session.user) return res.redirect('/');
  res.render('login', { error: null });
});

app.post('/login', (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).render('login', { error: 'Invalid username or password.' });
  }
  req.session.regenerate((err) => {
    if (err) return res.status(500).send('Session error.');
    req.session.user = {
      id: user.id,
      username: user.username,
      is_admin: !!user.is_admin,
      is_bookkeeper: !!user.is_bookkeeper,
    };
    res.redirect('/');
  });
});

app.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/login'));
});

// ---------- Calendar ----------

app.get('/', (req, res) => {
  const explicitView = ['week', 'month', '3month'].includes(req.query.view) ? req.query.view : null;
  let view = explicitView;
  if (!view && req.session.user) {
    // Logged-in users get the view they used last (stored per user).
    const row = db.prepare('SELECT last_view FROM users WHERE id = ?').get(req.session.user.id);
    if (row && ['week', 'month', '3month'].includes(row.last_view)) view = row.last_view;
  }
  if (!view) view = 'month';
  if (explicitView && req.session.user) {
    db.prepare('UPDATE users SET last_view = ? WHERE id = ?').run(explicitView, req.session.user.id);
  }
  const today = todayDate();
  let year = intIn(req.query.year, -1000000, 1000000);
  let month = intIn(req.query.month, 1, MONTHS_PER_YEAR);
  let day = intIn(req.query.day, 1, DAYS_PER_MONTH);
  if (year === null) year = today.year;
  if (month === null) month = today.month;
  if (day === null) day = (year === today.year && month === today.month) ? today.day : 1;
  const anchor = { year, month, day };
  const monthNames = getMonthNames();
  const weekdayNames = getWeekdayNames();
  const isAdmin = !!(req.session.user && req.session.user.is_admin);
  const categories = db.prepare('SELECT * FROM categories ORDER BY name').all();

  let prevUrl;
  let nextUrl;
  let heading;
  let week = null;
  let months = [];

  if (view === 'week') {
    // Week starts on the first weekday (Monday) of the continuous cycle.
    const start = addDays(anchor, -weekdayIndex(anchor));
    const end = addDays(start, 6);
    const entries = getEntriesBetween(
      toSerial(start.year, start.month, start.day),
      toSerial(end.year, end.month, end.day),
      isAdmin
    );
    const bySerial = new Map();
    for (const entry of entries) {
      if (!bySerial.has(entry.serial)) bySerial.set(entry.serial, []);
      bySerial.get(entry.serial).push(entry);
    }
    const days = [];
    for (let i = 0; i < 7; i++) {
      const date = addDays(start, i);
      const serial = toSerial(date.year, date.month, date.day);
      days.push({
        date,
        monthName: monthNames[date.month - 1],
        seventh: i === 6,
        isToday: date.year === today.year && date.month === today.month && date.day === today.day,
        entries: bySerial.get(serial) || [],
      });
    }
    const spansMonths = start.month !== end.month || start.year !== end.year;
    week = { days, spansMonths };
    const startName = monthNames[start.month - 1];
    const endName = monthNames[end.month - 1];
    if (!spansMonths) {
      heading = `${startName} ${start.day}–${end.day}, ${start.year}`;
    } else if (start.year === end.year) {
      heading = `${startName} ${start.day} – ${endName} ${end.day}, ${end.year}`;
    } else {
      heading = `${startName} ${start.day}, ${start.year} – ${endName} ${end.day}, ${end.year}`;
    }
    prevUrl = urlFor('week', addDays(start, -7));
    nextUrl = urlFor('week', addDays(start, 7));
  } else if (view === 'month') {
    months = [buildMonth(year, month, monthNames, today, isAdmin)];
    heading = `${monthNames[month - 1]} ${year}`;
    prevUrl = urlFor('month', addMonths(anchor, -1));
    nextUrl = urlFor('month', addMonths(anchor, 1));
  } else {
    const prevMonth = addMonths(anchor, -1);
    const nextMonth = addMonths(anchor, 1);
    months = [
      buildMonth(prevMonth.year, prevMonth.month, monthNames, today, isAdmin),
      buildMonth(year, month, monthNames, today, isAdmin),
      buildMonth(nextMonth.year, nextMonth.month, monthNames, today, isAdmin),
    ];
    const first = months[0];
    const last = months[2];
    heading = first.year === last.year
      ? `${first.name} – ${last.name} ${last.year}`
      : `${first.name} ${first.year} – ${last.name} ${last.year}`;
    // The window slides by exactly one month: the middle month becomes the
    // upper one, the lower one becomes the middle, and a new next month appears.
    prevUrl = urlFor('3month', prevMonth);
    nextUrl = urlFor('3month', nextMonth);
  }

  res.render('calendar', {
    view,
    heading,
    prevUrl,
    nextUrl,
    week,
    months,
    categories,
    monthNames,
    weekdayNames,
    today,
    todayMonthName: monthNames[today.month - 1],
    todayWeekdayName: weekdayNames[weekdayIndex(today)],
    jumpYear: year,
    jumpMonth: month,
  });
});

app.get('/day', (req, res) => {
  const { year, month } = parseDateQuery(req.query);
  const day = intIn(req.query.day, 1, DAYS_PER_MONTH);
  if (day === null) return res.redirect(`/?year=${year}&month=${month}`);
  const monthNames = getMonthNames();
  const isAdmin = !!(req.session.user && req.session.user.is_admin);
  const entries = db.prepare(`
    SELECT e.*, c.name AS category_name, c.color AS category_color, u.username AS author
    FROM entries e
    JOIN categories c ON c.id = e.category_id
    JOIN users u ON u.id = e.user_id
    WHERE e.year = ? AND e.month = ? AND e.day = ?
      AND (e.admin_only = 0 OR ? = 1)
    ORDER BY e.entry_order, e.id
  `).all(year, month, day, isAdmin ? 1 : 0);
  const categories = db.prepare('SELECT * FROM categories ORDER BY name').all();
  res.render('day', {
    year,
    month,
    day,
    monthName: monthNames[month - 1],
    weekdayName: getWeekdayNames()[weekdayIndex({ year, month, day })],
    entries,
    categories,
  });
});

// ---------- Entries ----------

function readEntryForm(body) {
  const year = intIn(body.year, -1000000, 1000000);
  const month = intIn(body.month, 1, MONTHS_PER_YEAR);
  const day = intIn(body.day, 1, DAYS_PER_MONTH);
  const categoryId = intIn(body.category_id, 1, 1000000000);
  const category = categoryId === null ? null : db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId);
  if (year === null || month === null || day === null || !category) return null;
  const title = cleanHtml(body.title);
  const text = cleanHtml(body.body);
  if (!plainText(title)) return null;
  return {
    year,
    month,
    day,
    categoryId: category.id,
    title,
    body: text,
    editableByAll: body.editable_by_all === 'on' ? 1 : 0,
    adminOnly: body.admin_only === 'on' ? 1 : 0,
  };
}

app.post('/entries', requireAuth, (req, res) => {
  const data = readEntryForm(req.body);
  if (!data) return res.status(400).send('Invalid entry: date, category and a non-empty title are required.');
  // Only admins can create admin-only entries; for everyone else the flag is ignored.
  const adminOnly = req.session.user.is_admin ? data.adminOnly : 0;
  db.prepare(
    'INSERT INTO entries (user_id, category_id, year, month, day, title, body, editable_by_all, admin_only, entry_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(req.session.user.id, data.categoryId, data.year, data.month, data.day, data.title, data.body, data.editableByAll, adminOnly, nextEntryOrder(data.year, data.month, data.day));
  res.redirect(calendarUrl(data.year, data.month, data.day) + `&msg=${encodeURIComponent('Entry created.')}`);
});

app.post('/entries/reorder', requireAuth, (req, res) => {
  const user = req.session.user;
  if (!user.is_admin && !user.is_bookkeeper) {
    return res.status(403).json({ error: 'Only admins and bookkeepers can reorder entries.' });
  }
  const year = intIn(req.body.year, -1000000, 1000000);
  const month = intIn(req.body.month, 1, MONTHS_PER_YEAR);
  const day = intIn(req.body.day, 1, DAYS_PER_MONTH);
  if (year === null || month === null || day === null) {
    return res.status(400).json({ error: 'Invalid entry date.' });
  }
  const rawIds = req.body.entry_ids === undefined ? [] : (Array.isArray(req.body.entry_ids) ? req.body.entry_ids : [req.body.entry_ids]);
  const ids = rawIds.map((value) => intIn(value, 1, 1000000000));
  if (ids.some((id) => id === null) || new Set(ids).size !== ids.length) {
    return res.status(400).json({ error: 'Invalid entry order.' });
  }
  const allEntries = db.prepare(`
    SELECT * FROM entries WHERE year = ? AND month = ? AND day = ?
    ORDER BY entry_order, id
  `).all(year, month, day);
  if (!allEntries.length) return res.status(404).json({ error: 'No entries found for this date.' });
  const visibleEntries = allEntries.filter((entry) => user.is_admin || !entry.admin_only);
  const visibleById = new Map(visibleEntries.map((entry) => [entry.id, entry]));
  if (ids.length !== visibleEntries.length || ids.some((id) => !visibleById.has(id))) {
    return res.status(400).json({ error: 'The entry list does not match this day.' });
  }
  const orderedVisible = ids.map((id) => visibleById.get(id));
  let visibleIndex = 0;
  const reordered = allEntries.map((entry) => {
    if (!user.is_admin && entry.admin_only) return entry;
    return orderedVisible[visibleIndex++];
  });
  const updateOrder = db.prepare('UPDATE entries SET entry_order = ? WHERE id = ?');
  db.transaction(() => {
    reordered.forEach((entry, index) => updateOrder.run(index, entry.id));
  })();
  res.json({ ok: true });
});

// JSON description of a single entry, used by the calendar popup.
// Readable by everyone; edit/delete flags depend on the viewing user.
app.get('/entries/:id', (req, res) => {
  const entry = loadEntry(intIn(req.params.id, 1, 1000000000) || -1);
  if (!entry) return res.status(404).json({ error: 'Entry not found.' });
  const user = req.session.user || null;
  // Admin-only entries are invisible to everyone else, including their existence.
  if (entry.admin_only && (!user || !user.is_admin)) {
    return res.status(404).json({ error: 'Entry not found.' });
  }
  const monthNames = getMonthNames();
  const weekdayNames = getWeekdayNames();
  res.json({
    id: entry.id,
    title: entry.title,
    body: entry.body,
    category_name: entry.category_name,
    category_color: entry.category_color,
    author: entry.author,
    date: `${weekdayNames[weekdayIndex(entry)]}, ${monthNames[entry.month - 1]} ${entry.day}, ${entry.year}`,
    admin_only: !!entry.admin_only,
    can_edit: user ? canEditEntry(user, entry) : false,
    can_delete: user ? canDeleteEntry(user, entry) : false,
    can_toggle_visibility: !!(user && user.is_admin),
  });
});

// Eye toggle: only admins can change whether an entry is admin-only.
app.post('/entries/:id/visibility', requireAdmin, (req, res) => {
  const id = intIn(req.params.id, 1, 1000000000) || -1;
  const entry = loadEntry(id);
  if (!entry) return res.status(404).send('Entry not found.');
  const adminOnly = req.body.admin_only === '1' || req.body.admin_only === 'on' ? 1 : 0;
  db.prepare('UPDATE entries SET admin_only = ? WHERE id = ?').run(adminOnly, id);
  if (req.get('Accept') === 'application/json') {
    return res.json({ id, admin_only: adminOnly });
  }
  res.redirect(req.get('Referer') || calendarUrl(entry.year, entry.month, entry.day));
});

app.get('/entries/:id/edit', requireAuth, (req, res) => {
  const entry = loadEntry(intIn(req.params.id, 1, 1000000000) || -1);
  if (!entry) return res.status(404).send('Entry not found.');
  if (entry.admin_only && !req.session.user.is_admin) return res.status(404).send('Entry not found.');
  if (!canEditEntry(req.session.user, entry)) {
    return res.status(403).send('You can only edit your own entries or entries shared for editing.');
  }
  const categories = db.prepare('SELECT * FROM categories ORDER BY name').all();
  const monthNames = getMonthNames();
  res.render('entry-edit', {
    entry,
    categories,
    monthName: monthNames[entry.month - 1],
    monthNames,
    canChangeSharing: canChangeSharing(req.session.user, entry),
  });
});

app.post('/entries/:id/update', requireAuth, (req, res) => {
  const id = intIn(req.params.id, 1, 1000000000) || -1;
  const entry = loadEntry(id);
  if (!entry) return res.status(404).send('Entry not found.');
  if (entry.admin_only && !req.session.user.is_admin) return res.status(404).send('Entry not found.');
  if (!canEditEntry(req.session.user, entry)) {
    return res.status(403).send('You can only edit your own entries or entries shared for editing.');
  }
  const data = readEntryForm(req.body);
  if (!data) return res.status(400).send('Invalid entry: date, category and a non-empty title are required.');
  // Only the creator and admins may change the sharing flag; other editors
  // keep the existing value even if they submit a different one.
  const editableByAll = canChangeSharing(req.session.user, entry) ? data.editableByAll : entry.editable_by_all;
  // Only admins may change the admin-only visibility flag.
  const adminOnly = req.session.user.is_admin ? data.adminOnly : entry.admin_only;
  const dateChanged = data.year !== entry.year || data.month !== entry.month || data.day !== entry.day;
  const entryOrder = dateChanged ? nextEntryOrder(data.year, data.month, data.day) : entry.entry_order;
  db.prepare(
    `UPDATE entries SET category_id = ?, year = ?, month = ?, day = ?, title = ?, body = ?, editable_by_all = ?, admin_only = ?, entry_order = ?,
     updated_at = datetime('now') WHERE id = ?`
  ).run(data.categoryId, data.year, data.month, data.day, data.title, data.body, editableByAll, adminOnly, entryOrder, id);
  res.redirect(calendarUrl(data.year, data.month, data.day) + `&msg=${encodeURIComponent('Entry updated.')}`);
});

app.post('/entries/:id/delete', requireAuth, (req, res) => {
  const id = intIn(req.params.id, 1, 1000000000) || -1;
  const entry = loadEntry(id);
  if (!entry) return res.status(404).send('Entry not found.');
  if (entry.admin_only && !req.session.user.is_admin) return res.status(404).send('Entry not found.');
  if (!canDeleteEntry(req.session.user, entry)) return res.status(403).send('You can only delete your own entries.');
  db.prepare('DELETE FROM entries WHERE id = ?').run(id);
  res.redirect(calendarUrl(entry.year, entry.month, entry.day) + `&msg=${encodeURIComponent('Entry deleted.')}`);
});

// ---------- Admin ----------

app.get('/admin', requireAdmin, (req, res) => {
  const users = db.prepare(`
    SELECT u.id, u.username, u.password_plain, u.is_admin, u.is_bookkeeper, u.created_at, COUNT(e.id) AS entry_count
    FROM users u LEFT JOIN entries e ON e.user_id = u.id
    GROUP BY u.id ORDER BY u.username
  `).all();
  const categories = db.prepare(`
    SELECT c.*, COUNT(e.id) AS entry_count
    FROM categories c LEFT JOIN entries e ON e.category_id = c.id
    GROUP BY c.id ORDER BY c.name
  `).all();
  res.render('admin', {
    users,
    categories,
    monthNames: getMonthNames(),
    weekdayNames: getWeekdayNames(),
    currentDate: getCurrentDate(),
  });
});

app.post('/admin/current-date', requireAdmin, (req, res) => {
  const year = intIn(req.body.year, -1000000, 1000000);
  const month = intIn(req.body.month, 1, MONTHS_PER_YEAR);
  const day = intIn(req.body.day, 1, DAYS_PER_MONTH);
  if (year === null || month === null || day === null) {
    return res.status(400).send('Invalid current date: year must be a number, month 1-12 and day 1-30.');
  }
  setCurrentDate({ year, month, day });
  res.redirect(`/admin?msg=${encodeURIComponent('Current date saved.')}`);
});

app.post('/admin/weekdays', requireAdmin, (req, res) => {
  const names = [];
  for (let i = 1; i <= 7; i++) {
    const name = String(req.body[`weekday_${i}`] || '').trim();
    if (!name) return res.status(400).send('All seven weekday names are required.');
    names.push(name.slice(0, 60));
  }
  setWeekdayNames(names);
  res.redirect(`/admin?msg=${encodeURIComponent('Weekday names saved.')}`);
});

app.post('/admin/months', requireAdmin, (req, res) => {
  const names = [];
  for (let i = 1; i <= MONTHS_PER_YEAR; i++) {
    const name = String(req.body[`month_${i}`] || '').trim();
    if (!name) return res.status(400).send('All twelve month names are required.');
    names.push(name.slice(0, 60));
  }
  setMonthNames(names);
  res.redirect(`/admin?msg=${encodeURIComponent('Month names saved.')}`);
});

app.post('/admin/categories', requireAdmin, (req, res) => {
  const parsed = validateCategoryInput(req.body);
  if (parsed.error) return res.status(400).send(parsed.error);
  try {
    db.prepare('INSERT INTO categories (name, color) VALUES (?, ?)').run(parsed.name, parsed.color);
    res.redirect(`/admin?msg=${encodeURIComponent(`Category "${parsed.name}" created.`)}`);
  } catch {
    res.status(400).send('A category with that name already exists.');
  }
});

// ---------- Entry types (admins and bookkeepers) ----------

app.get('/entry-types', requireEntryTypeManager, (req, res) => {
  const categories = db.prepare(`
    SELECT c.*, COUNT(e.id) AS entry_count
    FROM categories c LEFT JOIN entries e ON e.category_id = c.id
    GROUP BY c.id ORDER BY c.name
  `).all();
  res.render('entry-types', { categories });
});

app.post('/entry-types', requireEntryTypeManager, (req, res) => {
  const parsed = validateCategoryInput(req.body);
  if (parsed.error) return res.status(400).send(parsed.error);
  try {
    db.prepare('INSERT INTO categories (name, color) VALUES (?, ?)').run(parsed.name, parsed.color);
    res.redirect(`/entry-types?msg=${encodeURIComponent(`Entry type "${parsed.name}" created.`)}`);
  } catch {
    res.status(400).send('An entry type with that name already exists.');
  }
});

app.get('/admin/categories/:id/edit', requireAdmin, (req, res) => {
  const id = intIn(req.params.id, 1, 1000000000) || -1;
  const category = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  if (!category) return res.status(404).send('Category not found.');
  res.render('category-edit', { category });
});

app.post('/admin/categories/:id/update', requireAdmin, (req, res) => {
  const id = intIn(req.params.id, 1, 1000000000) || -1;
  const category = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  if (!category) return res.status(404).send('Category not found.');
  const name = String(req.body.name || '').trim().slice(0, 60);
  const color = String(req.body.color || '');
  if (!name) return res.status(400).send('Category name is required.');
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) return res.status(400).send('Color must be a hex value like #b87333.');
  try {
    db.prepare('UPDATE categories SET name = ?, color = ? WHERE id = ?').run(name, color, id);
    res.redirect(`/admin?msg=${encodeURIComponent(`Category "${name}" updated.`)}`);
  } catch {
    res.status(400).send('A category with that name already exists.');
  }
});

app.post('/admin/categories/:id/delete', requireAdmin, (req, res) => {
  const id = intIn(req.params.id, 1, 1000000000) || -1;
  const category = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  if (!category) return res.status(404).send('Category not found.');
  const used = db.prepare('SELECT COUNT(*) AS n FROM entries WHERE category_id = ?').get(id).n;
  if (used > 0) {
    return res.status(400).send(`Category "${category.name}" is used by ${used} entr${used === 1 ? 'y' : 'ies'}. Delete or recategorize those entries first.`);
  }
  db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  res.redirect(`/admin?msg=${encodeURIComponent(`Category "${category.name}" deleted.`)}`);
});

app.post('/admin/users', requireAdmin, (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const isAdmin = req.body.is_admin === 'on' ? 1 : 0;
  const isBookkeeper = req.body.is_bookkeeper === 'on' ? 1 : 0;
  if (!/^[A-Za-z0-9_.-]{2,40}$/.test(username)) {
    return res.status(400).send('Username must be 2-40 characters: letters, numbers, dot, dash, underscore.');
  }
  // Empty passwords are allowed: the empty string is hashed like any other
  // password, so these users log in with an empty password (and only that).
  if (password && password.length < 6) {
    return res.status(400).send('Password must be at least 6 characters (or leave it empty for an empty password).');
  }
  try {
    db.prepare('INSERT INTO users (username, password_hash, password_plain, is_admin, is_bookkeeper) VALUES (?, ?, ?, ?, ?)')
      .run(username, bcrypt.hashSync(password, 10), password, isAdmin, isBookkeeper);
    const note = password ? '' : ' (empty password)';
    res.redirect(`/admin?msg=${encodeURIComponent(`User "${username}" created.${note}`)}`);
  } catch {
    res.status(400).send('A user with that name already exists.');
  }
});

app.get('/admin/users/:id/edit', requireAdmin, (req, res) => {
  const id = intIn(req.params.id, 1, 1000000000) || -1;
  const target = db.prepare('SELECT id, username, password_plain, is_admin, is_bookkeeper FROM users WHERE id = ?').get(id);
  if (!target) return res.status(404).send('User not found.');
  res.render('user-edit', { target });
});

app.post('/admin/users/:id/update', requireAdmin, (req, res) => {
  const id = intIn(req.params.id, 1, 1000000000) || -1;
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!target) return res.status(404).send('User not found.');
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const isAdmin = req.body.is_admin === 'on' ? 1 : 0;
  const isBookkeeper = req.body.is_bookkeeper === 'on' ? 1 : 0;
  if (!/^[A-Za-z0-9_.-]{2,40}$/.test(username)) {
    return res.status(400).send('Username must be 2-40 characters: letters, numbers, dot, dash, underscore.');
  }
  if (password && password.length < 6) {
    return res.status(400).send('Password must be at least 6 characters (or leave it blank to keep the current one).');
  }
  if (target.is_admin && !isAdmin && db.prepare('SELECT COUNT(*) AS n FROM users WHERE is_admin = 1').get().n <= 1) {
    return res.status(400).send('Cannot remove the last admin account.');
  }
  try {
    if (password) {
      db.prepare('UPDATE users SET username = ?, password_hash = ?, password_plain = ?, is_admin = ?, is_bookkeeper = ? WHERE id = ?')
        .run(username, bcrypt.hashSync(password, 10), password, isAdmin, isBookkeeper, id);
    } else {
      db.prepare('UPDATE users SET username = ?, is_admin = ?, is_bookkeeper = ? WHERE id = ?').run(username, isAdmin, isBookkeeper, id);
    }
  } catch {
    return res.status(400).send('A user with that name already exists.');
  }
  if (id === req.session.user.id) {
    req.session.user.username = username;
    req.session.user.is_admin = !!isAdmin;
    req.session.user.is_bookkeeper = !!isBookkeeper;
  }
  res.redirect(`/admin?msg=${encodeURIComponent(`User "${username}" updated.`)}`);
});

app.post('/admin/users/:id/delete', requireAdmin, (req, res) => {
  const id = intIn(req.params.id, 1, 1000000000) || -1;
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!target) return res.status(404).send('User not found.');
  if (target.id === req.session.user.id) return res.status(400).send('You cannot delete your own account.');
  if (target.is_admin && db.prepare('SELECT COUNT(*) AS n FROM users WHERE is_admin = 1').get().n <= 1) {
    return res.status(400).send('Cannot delete the last admin account.');
  }
  const reassigned = db.prepare('SELECT COUNT(*) AS n FROM entries WHERE user_id = ?').get(id).n;
  db.transaction(() => {
    db.prepare('UPDATE entries SET user_id = ? WHERE user_id = ?').run(req.session.user.id, id);
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
  })();
  const note = reassigned > 0 ? ` Their ${reassigned} entr${reassigned === 1 ? 'y was' : 'ies were'} reassigned to you.` : '';
  res.redirect(`/admin?msg=${encodeURIComponent(`User "${target.username}" deleted.${note}`)}`);
});

app.use((req, res) => res.status(404).send('Not found.'));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).send('Unexpected server error.');
});

app.listen(PORT, () => {
  console.log(`Odyssey Calendar listening on port ${PORT}`);
});
