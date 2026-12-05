CREATE TABLE accounts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash BLOB NOT NULL,
    salt BLOB NOT NULL
);
CREATE TABLE sessions (
    token_hash BLOB PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
);
ALTER TABLE profiles ADD COLUMN owner_id TEXT REFERENCES accounts(id);
CREATE INDEX profiles_owner ON profiles(owner_id);
CREATE TABLE bookmarks (
    user_id TEXT NOT NULL REFERENCES accounts(id),
    profile_id TEXT NOT NULL REFERENCES profiles(id),
    PRIMARY KEY (user_id, profile_id)
);
CREATE TABLE messages (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id),
    customer_id TEXT NOT NULL REFERENCES accounts(id),
    sender_id TEXT NOT NULL REFERENCES accounts(id),
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX messages_thread ON messages(profile_id, customer_id);
CREATE TABLE bookings (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id),
    customer_id TEXT NOT NULL REFERENCES accounts(id),
    date TEXT NOT NULL,
    time TEXT NOT NULL,
    note TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK(status IN ('pending','accepted','declined','completed','cancelled')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE reviews (
    booking_id TEXT PRIMARY KEY REFERENCES bookings(id),
    rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE support_tickets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES accounts(id),
    category TEXT NOT NULL,
    subject TEXT NOT NULL,
    booking_id TEXT REFERENCES bookings(id),
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE support_messages (
    id INTEGER PRIMARY KEY,
    ticket_id TEXT NOT NULL REFERENCES support_tickets(id),
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE market_items (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    condition TEXT NOT NULL,
    condition_note TEXT NOT NULL,
    price INTEGER NOT NULL CHECK(price >= 0),
    city TEXT NOT NULL,
    seller TEXT NOT NULL,
    image TEXT NOT NULL,
    description TEXT NOT NULL,
    specs TEXT NOT NULL CHECK(json_valid(specs)),
    available INTEGER NOT NULL DEFAULT 1 CHECK(available IN (0,1))
);
CREATE TABLE market_orders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES accounts(id),
    items TEXT NOT NULL CHECK(json_valid(items)),
    subtotal INTEGER NOT NULL,
    shipping INTEGER NOT NULL,
    delivery TEXT NOT NULL CHECK(delivery IN ('courier','pickup','cod')),
    payment TEXT NOT NULL CHECK(payment IN ('blik','card','cod')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
