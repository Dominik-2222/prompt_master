ALTER TABLE profiles ADD COLUMN specialty TEXT NOT NULL DEFAULT '';
ALTER TABLE profiles ADD COLUMN demo_price INTEGER;
ALTER TABLE bookings ADD COLUMN cancelled_by TEXT REFERENCES accounts(id);
ALTER TABLE bookings ADD COLUMN cancellation_seen INTEGER NOT NULL DEFAULT 0;
CREATE TABLE demo_hires (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES accounts(id),
    profile_id TEXT NOT NULL REFERENCES profiles(id),
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','replacement','provider_cancelled','client_cancelled','completed')),
    replaces_id TEXT REFERENCES demo_hires(id),
    simulate_at TEXT,
    date TEXT,
    time TEXT,
    seen INTEGER NOT NULL DEFAULT 1,
    archived INTEGER NOT NULL DEFAULT 0,
    rating INTEGER CHECK(rating BETWEEN 1 AND 5),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX demo_hires_user ON demo_hires(user_id);
CREATE UNIQUE INDEX demo_hires_active ON demo_hires(user_id,profile_id) WHERE status IN ('active','replacement');
