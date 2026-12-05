CREATE TABLE IF NOT EXISTS profiles (
    id           TEXT PRIMARY KEY,
    name         TEXT NOT NULL,
    title        TEXT NOT NULL,
    kind         TEXT NOT NULL CHECK (kind IN ('thing', 'skill', 'time')),
    mode         TEXT NOT NULL CHECK (mode IN ('give', 'lend', 'help', 'swap')),
    city         TEXT NOT NULL,
    availability TEXT NOT NULL,
    description  TEXT NOT NULL,
    contact      TEXT NOT NULL DEFAULT '',
    remote       INTEGER NOT NULL DEFAULT 0 CHECK (remote IN (0, 1)),
    active       INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    demo         INTEGER NOT NULL DEFAULT 0 CHECK (demo IN (0, 1)),
    tags_json    TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags_json) AND json_type(tags_json) = 'array'),
    signals_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(signals_json) AND json_type(signals_json) = 'array'),
    updated_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS profiles_catalog ON profiles (active, kind, city);
