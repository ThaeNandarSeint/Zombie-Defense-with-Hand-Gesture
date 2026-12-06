CREATE TABLE users (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username      TEXT        NOT NULL,
  password_hash TEXT        NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT username_format CHECK (username ~ '^[A-Za-z0-9_]{3,20}$')
);
-- Usernames are unique regardless of case ("Bob" and "bob" can't both exist).
CREATE UNIQUE INDEX users_username_lower_idx ON users (lower(username));

CREATE TABLE sessions (
  -- SHA-256 of the cookie token; the raw token is never stored.
  token_hash  BYTEA       PRIMARY KEY,
  user_id     BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at  TIMESTAMPTZ NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

CREATE TABLE scores (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id        BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mode           TEXT        NOT NULL CHECK (mode IN ('survival', 'time_attack', 'boss_battle')),
  score          INTEGER     NOT NULL CHECK (score >= 0),
  kills          INTEGER     NOT NULL CHECK (kills >= 0),
  waves          INTEGER     NOT NULL CHECK (waves >= 0),
  accuracy       REAL        NOT NULL CHECK (accuracy BETWEEN 0 AND 1),
  headshots      INTEGER     NOT NULL CHECK (headshots >= 0),
  best_combo     INTEGER     NOT NULL CHECK (best_combo >= 0),
  time_survived  REAL        NOT NULL CHECK (time_survived >= 0),
  victory        BOOLEAN     NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Serves "best score per player per mode" and "a player's own history".
CREATE INDEX scores_mode_user_score_idx ON scores (mode, user_id, score DESC, created_at);
CREATE INDEX scores_mode_created_idx ON scores (mode, created_at);
