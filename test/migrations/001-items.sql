CREATE TABLE items (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  UNIQUE (id, user_id)
);
CREATE TABLE item_tags (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL,
  tag TEXT NOT NULL,
  FOREIGN KEY (item_id, user_id) REFERENCES items(id, user_id) ON DELETE CASCADE
);
CREATE TABLE prefs (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  k TEXT NOT NULL,
  v TEXT NOT NULL,
  UNIQUE (user_id, k)
);
-- A column unique across users, resolved by REPLACE: the way a careless schema lets one user delete another's row.
CREATE TABLE slots (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL UNIQUE ON CONFLICT REPLACE
);
