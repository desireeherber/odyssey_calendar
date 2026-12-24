module.exports = function createStore(session, db) {
  class SqliteStore extends session.Store {
    get(sid, callback) {
      try {
        const row = db.prepare('SELECT sess, expires_at FROM sessions WHERE sid = ?').get(sid);
        if (!row) return callback(null, null);
        if (row.expires_at <= Date.now()) {
          db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
          return callback(null, null);
        }
        return callback(null, JSON.parse(row.sess));
      } catch (err) {
        return callback(err);
      }
    }

    set(sid, sess, callback) {
      try {
        const maxAge = (sess.cookie && sess.cookie.maxAge) || 86400000;
        const expires = Date.now() + maxAge;
        db.prepare(
          `INSERT INTO sessions (sid, sess, expires_at) VALUES (?, ?, ?)
           ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires_at = excluded.expires_at`
        ).run(sid, JSON.stringify(sess), expires);
        if (callback) callback(null);
      } catch (err) {
        if (callback) callback(err);
      }
    }

    destroy(sid, callback) {
      try {
        db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
        if (callback) callback(null);
      } catch (err) {
        if (callback) callback(err);
      }
    }
  }

  const timer = setInterval(() => {
    try {
      db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
    } catch {
      // ignore cleanup errors
    }
  }, 3600000);
  timer.unref();

  return new SqliteStore();
};
