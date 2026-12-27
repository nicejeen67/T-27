-- Initial schema: private authentication, progress, characters, money and audit records.
CREATE TABLE IF NOT EXISTS schema_version(version INTEGER PRIMARY KEY, installed_at TEXT NOT NULL);
    INSERT OR IGNORE INTO schema_version VALUES(1, strftime('%Y-%m-%dT%H:%M:%fZ','now'));
    CREATE TABLE IF NOT EXISTS users(
      id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL, password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user','admin')),
      status TEXT NOT NULL CHECK(status IN ('pending','approved','suspended','rejected')),
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL, approved_at TEXT,
      approved_by TEXT REFERENCES users(id), last_login_at TEXT
    );
    CREATE TABLE IF NOT EXISTS sessions(
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      csrf_token TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, last_seen_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE TABLE IF NOT EXISTS user_progress(
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      revision INTEGER NOT NULL CHECK(revision>=1), checkpoint_json TEXT NOT NULL, summary_json TEXT NOT NULL,
      member_level INTEGER NOT NULL CHECK(member_level BETWEEN 1 AND 10), currency INTEGER NOT NULL CHECK(currency>=0),
      score INTEGER NOT NULL CHECK(score>=0), campaign_id TEXT NOT NULL, field_index INTEGER NOT NULL,
      game_status TEXT NOT NULL, completed_stages_json TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS characters(
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, character_index INTEGER NOT NULL CHECK(character_index BETWEEN 0 AND 3),
      role TEXT NOT NULL, rank INTEGER NOT NULL CHECK(rank BETWEEN 1 AND 10), xp REAL NOT NULL,
      hp REAL NOT NULL, max_hp REAL NOT NULL, energy REAL NOT NULL, alive INTEGER NOT NULL, flight_unlocked INTEGER NOT NULL,
      PRIMARY KEY(user_id,character_index)
    );
    CREATE TABLE IF NOT EXISTS wallet_ledger(
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      revision INTEGER NOT NULL, amount INTEGER NOT NULL, balance INTEGER NOT NULL,
      reason TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(user_id,revision)
    );
    CREATE INDEX IF NOT EXISTS wallet_user ON wallet_ledger(user_id,id DESC);
    CREATE TABLE IF NOT EXISTS audit_log(
      id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id TEXT REFERENCES users(id), target_user_id TEXT REFERENCES users(id),
      action TEXT NOT NULL, details_json TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS audit_target ON audit_log(target_user_id,id DESC);
