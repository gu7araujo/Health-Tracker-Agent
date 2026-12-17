-- Conversations: the transcript per conversation, owned by one principal (lesson 11).
CREATE TABLE IF NOT EXISTS conversations (
  id              text PRIMARY KEY,
  owner           text NOT NULL,              -- session token's sub
  messages        jsonb NOT NULL,             -- the exact transcript sent to the API (health data!)
  last_message_id text,
  tool_rounds     int NOT NULL DEFAULT 0,
  lease_token     text,                       -- who holds the per-conversation lock
  lease_until     timestamptz,                -- lock expiry, in case a holder dies
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversations_updated_at ON conversations (updated_at);

-- Free quota per principal per day (lesson 10).
CREATE TABLE IF NOT EXISTS usage_daily (
  principal text NOT NULL,
  day       date NOT NULL,
  turns     int    NOT NULL DEFAULT 0,
  tokens    bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (principal, day)
);

-- Retention: run daily (or opportunistically). Transcripts are health data: keep them short.
-- DELETE FROM conversations WHERE updated_at < now() - interval '7 days';
-- DELETE FROM usage_daily  WHERE day < current_date - 35;
