-- ReelsFolio first-party analytics (Cloudflare D1)
-- Run once after creating the database, or let the worker create these on first request.

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  referrer TEXT,
  landing_path TEXT,
  device TEXT,
  os TEXT,
  browser TEXT,
  viewport TEXT,
  connection TEXT,
  language TEXT,
  timezone TEXT,
  reduced_motion INTEGER,
  ttfb_ms INTEGER,
  fcp_ms INTEGER,
  load_ms INTEGER,
  visitor_id TEXT,
  country TEXT,
  region TEXT,
  city TEXT,
  hardware TEXT,
  ready_ms INTEGER,
  video_ms INTEGER
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  action TEXT NOT NULL,
  payload TEXT
);

CREATE INDEX IF NOT EXISTS idx_events_session ON events(session_id);
CREATE INDEX IF NOT EXISTS idx_events_action_ts ON events(action, ts);
CREATE INDEX IF NOT EXISTS idx_sessions_started ON sessions(started_at);
CREATE INDEX IF NOT EXISTS idx_sessions_visitor ON sessions(visitor_id);

CREATE TABLE IF NOT EXISTS likes (
  video_id TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0
);

-- Visitor comments: live as soon as they are posted; status 'hidden' takes one down.
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id TEXT NOT NULL,
  text TEXT NOT NULL,
  name TEXT,
  visitor_id TEXT,
  avatar_seed TEXT,
  ip_hash TEXT,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'visible'
);

CREATE INDEX IF NOT EXISTS idx_comments_video ON comments(video_id, created_at);
CREATE INDEX IF NOT EXISTS idx_comments_ip ON comments(ip_hash, created_at);

-- Likes on comments: one row per visitor per comment.
CREATE TABLE IF NOT EXISTS comment_likes (
    comment_id INTEGER NOT NULL,
    visitor_id TEXT NOT NULL,
    ip_hash TEXT,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (comment_id, visitor_id)
);
CREATE INDEX IF NOT EXISTS idx_comment_likes_ip ON comment_likes(ip_hash, created_at);

-- People blocked from commenting, by browser visitor id and by salted address hash. Their new comments are kept hidden.
CREATE TABLE IF NOT EXISTS comment_blocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visitor_id TEXT,
  ip_hash TEXT,
  label TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_comment_blocks_ip ON comment_blocks(ip_hash);
CREATE INDEX IF NOT EXISTS idx_comment_blocks_visitor ON comment_blocks(visitor_id);

-- Names the site's owner gives visitors in the dashboard.
CREATE TABLE IF NOT EXISTS visitor_labels (
  visitor_id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Devices the dashboard sends notifications to, and the push keys and like round-up time.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  comments INTEGER NOT NULL DEFAULT 1,
  likes INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS push_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- Guests in the order they first came: number 1 is the first visitor the site had. Visits on localhost get none.
CREATE TABLE IF NOT EXISTS visitors (
    number INTEGER PRIMARY KEY AUTOINCREMENT,
    visitor_id TEXT NOT NULL UNIQUE,
    first_seen INTEGER NOT NULL
);
