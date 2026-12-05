ALTER TABLE market_items ADD COLUMN export_id TEXT;
ALTER TABLE market_items ADD COLUMN display_order INTEGER;
CREATE UNIQUE INDEX market_items_export_id ON market_items(export_id);
CREATE TABLE noter_searches (
    id INTEGER PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    query TEXT NOT NULL,
    report TEXT NOT NULL CHECK(json_valid(report) AND json_type(report)='array'),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX noter_searches_user ON noter_searches(user_id, id);
