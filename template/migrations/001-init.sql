-- Every table needs user_id; the kit refuses to start without it.
-- UNIQUE (id, user_id) is what lets a child table point at this one without being able to
-- point at another user's row. A child table references its parent by both columns:
--
--   CREATE TABLE item_tags (
--     id INTEGER PRIMARY KEY,
--     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
--     item_id INTEGER NOT NULL,
--     tag TEXT NOT NULL,
--     FOREIGN KEY (item_id, user_id) REFERENCES items(id, user_id) ON DELETE CASCADE
--   );
--
-- The kit refuses to start if a foreign key between tool tables leaves user_id out.
-- Child foreign keys must be ON DELETE CASCADE or RESTRICT, never SET NULL, and a UNIQUE constraint
-- on a user's data should include user_id (UNIQUE (user_id, name)).
CREATE TABLE items (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (id, user_id)
);
CREATE INDEX items_user ON items (user_id, id DESC);
