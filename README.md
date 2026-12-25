# Odyssey Calendar

A small self-hosted calendar for custom calendars: **12 months with editable names, 30 days per month, arranged in 7-day weeks with the 7th day highlighted**. Entries are color-coded by admin-defined categories and support rich text (bold, italic, underline, strikethrough, lists, quotes, line breaks and tables).

Beige, white, red and copper design. Admin account plus regular user accounts.

## Features

- Three view modes on the main page: **current week** (7 days, arrows move ±1 week), **current month** (arrows move ±1 month) and **3 month view** (previous/current/next month stacked; arrows slide the window by exactly one month, so the middle month moves up, the lower month becomes the middle and a new next month appears).
- Month grid: 30 days in 7-column weeks. **Weekdays run in one continuous cycle across all months** (Monday to Sunday by default, editable in the admin panel): day 1 of a month simply continues the weekday sequence of the previous month, and the seventh weekday (Sunday) column is highlighted. Weeks can cross month boundaries.
- Default month names are the twelve months of the year 499 DA (Monat des Neubeginns to Monat der Heimkehr); custom names are never overwritten by updates.
- **Era label**: the year is followed by **DA** in the calendar heading, in every month overview title (month and 3-month views) and on the day page. Hovering over it opens a small popup spelling out **Dawn Age**, which closes when the hover ends.
- **Current date**: the admin panel sets the date shown as "Today" at the top of the calendar (default: year 499, month 6). The calendar opens on that month, and the current day is highlighted with a green fill (distinct from the copper Sunday highlight) in all views. It does not follow the server's real clock.
- **View memory**: logged-in users automatically get the view (week / month / 3-month) they used last; anonymous visitors get the month view.
- Editable month names (admin panel).
- Entry types (categories) can be **edited** in the admin panel — name and color — using a visual **color wheel picker** (drag on the wheel for hue/saturation, slider for brightness, or type a hex code).
- Multiple entries per day, each with a color-coded category, a rich-text **title** (shown in the calendar cell) and a rich-text **body** (shown on the day page).
- Each day cell has a small **+ button** (logged-in users) that jumps straight to that day's new-entry form. Clicking an entry opens a **description popup** with the full text, category, date and author, plus **Edit/Delete buttons whenever the viewer is allowed** to use them (permissions are checked server-side). After saving or deleting an entry you return automatically to the calendar (in your last-used view). The edit form lets you **move an entry to another day, month or year** (editable date fields), or use **Cancel** to return to the calendar without saving. Day tiles keep a fixed height; overflowing entries use an always-visible **14px custom red right-side scrollbar** with a draggable thumb, reserved space that keeps entry outlines clear, and mousewheel scrolling anywhere over the tile.
- **Drag-and-drop entry ordering**: admins and bookkeepers can hold the left mouse button on an entry in the calendar overview and drag it within the same day. A light-grey bar shows the snap position; the order is saved in SQLite and used in calendar and day views. Other roles cannot reorder entries.
- **Expandable day tiles**: clicking a tile's blank area expands it to show every entry without internal scrolling; clicking it again or anywhere else collapses it. Entry popups, day links, add buttons, dragging and scrollbar controls keep their existing behavior.
- Rich text: bold, italic, underline, strikethrough, **superscript (Hochgestellt)** and **subscript (Niedergestellt)**, bulleted/numbered lists, quotes, line breaks and tables — plus **font style** (Georgia, Arial, Verdana, Times New Roman, Courier New, Comic Sans), **font size** (tiny to giant, each option shown in its own size) and **text color** (color picker + rainbow presets incl. pink and turquoise, plus black and white). Font names in the dropdown are shown in their own typeface. All HTML is sanitized server-side (allowlist), so script injection is stripped.
- Accounts: seeded admin (default username `dm`) + a **User Registry** in the admin panel where admins can see all usernames and passwords, and add, edit and delete users. Roles: **admin** (everything, incl. admin panel and admin-only entries), **bookkeeper** (add entries, edit/delete all non-admin-only entries, and create entry types via their own Entry types page), **user** (own entries plus shared edits). Admins moderate everything, manage categories, month names and users. Note: passwords are stored in readable form so the registry can display them — anyone with admin or database access can read them. **Empty passwords are allowed when creating a user**; such accounts show "(empty)" in the registry and can log in with an empty password (any other password fails).
- Per-entry sharing: a checkbox on the entry form marks an entry as **editable by all users**. Users can always edit and delete their own entries; shared entries can be edited by everyone, but only the creator or an admin can change the sharing flag or delete the entry.
- **Admin-only entries**: admins can mark an entry as visible only to admins (checkbox on the entry form, or the **eye icon toggle** in the entry popup and on the day page). Hidden entries disappear from calendars, day pages and the JSON endpoint for everyone else; only admins can change the flag. Admins see them dimmed with a dashed border.
- The calendar is **publicly readable**: everyone can view the month/week/3-month views and all entries without logging in. Login is required only for creating entries, editing/deleting (subject to the sharing rules) and the admin panel.
- Session login (SQLite-backed sessions), CSRF protection on all forms, bcrypt password hashing.

## Tech

Node.js (>= 18) + Express + EJS + SQLite (`better-sqlite3`). No build step, no frontend framework.

## Run locally

```bash
npm install
cp .env.example .env   # set SESSION_SECRET and ADMIN_PASSWORD
npm start              # http://localhost:8472
```

On first run (empty database) an admin account is seeded from `ADMIN_USERNAME` / `ADMIN_PASSWORD`
(default username: `dm`; default password: `changeme` — **set `ADMIN_PASSWORD` in `.env` on the
server before first run**; the real password is deliberately not committed to this public repo),
along with these pregenerated entry types:

- **Story Event** — turquoise blue `#40e0d0`
- **Setting Event** — dark blue `#191970`
- **Session Event** — green `#228b22`
- **Character Event** — red `#a63328`
- **Quest Event** — gold-yellow `#ffd700`
- **Followers General Event** — light purple `#d8bfd8`
- **Follower Personal Event** — pale pink `#fadadd`

Seeding only happens when the database is empty; later changes to `.env` do not overwrite existing
accounts or categories. On an existing installation you can add or rename entry types in the admin
panel.

Configuration via environment variables (or `.env`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8472` | HTTP port |
| `SESSION_SECRET` | dev value | **Set to a long random string in production** |
| `ADMIN_USERNAME` | `admin` | Seed admin username (first run only) |
| `ADMIN_PASSWORD` | `changeme` | Seed admin password (first run only) |
| `DATA_DIR` | `./data` | Where `calendar.db` is stored |
| `COOKIE_SECURE` | unset | Set to `1` when serving over HTTPS |

## Deploy on an Oracle Cloud Always Free Ubuntu VM

1. **Install Node.js 20 LTS and build tools** (SSH into the VM):

   ```bash
   sudo apt update
   sudo apt install -y build-essential python3 ca-certificates curl
   curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
   sudo apt install -y nodejs
   ```

2. **Copy the app to the VM** (e.g. `git clone` your repo into `/opt/odyssey-calendar` or `scp` the files), then:

   ```bash
   cd /opt/odyssey-calendar
   npm install --omit=dev
   cp .env.example .env
   # edit .env: set SESSION_SECRET and ADMIN_PASSWORD before first start
   ```

3. **Open the firewall.** In the OCI console, add an ingress rule to the instance's security list
   (e.g. TCP port `8472` from your IP range), and on the VM either open the port:

   ```bash
   sudo ufw allow 8472/tcp
   ```

   or run behind nginx/Apache as a reverse proxy (recommended if you want HTTPS; then set
   `COOKIE_SECURE=1`).

4. **Run it as a service** — `/etc/systemd/system/odyssey-calendar.service`:

   ```ini
   [Unit]
   Description=Odyssey Calendar
   After=network.target

   [Service]
   Type=simple
   User=ubuntu
   WorkingDirectory=/opt/odyssey-calendar
   EnvironmentFile=/opt/odyssey-calendar/.env
   ExecStart=/usr/bin/node server.js
   Restart=on-failure

   [Install]
   WantedBy=multi-user.target
   ```

   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now odyssey-calendar
   ```

5. **Log in** as the seeded admin, then use the **Admin** page to rename months, create categories
   (name + color) and create user accounts.

## Backups

All data lives in `DATA_DIR` (default `./data/calendar.db`). Copy that file (plus `calendar.db-wal`
if present, or use `sqlite3 calendar.db ".backup 'backup.db'"`) to back up. Sessions are stored in
the same database.
