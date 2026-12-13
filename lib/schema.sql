CREATE TABLE IF NOT EXISTS observations (
  home_id     text        NOT NULL, -- SHA-256 of the household key; the key itself is never stored
  device_id   text        NOT NULL,
  id          text        NOT NULL, -- made on the phone
  state       text        NOT NULL CHECK (state IN ('on', 'off')),
  observed_at timestamptz NOT NULL,
  sent_at     timestamptz NOT NULL,
  received_at timestamptz NOT NULL,
  PRIMARY KEY (home_id, device_id, id) -- a retry hits this and is ignored
);

CREATE INDEX IF NOT EXISTS observations_by_time ON observations (home_id, observed_at);

-- Reports can be added, never changed.
CREATE OR REPLACE FUNCTION refuse_observation_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'observations is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER observations_append_only
  BEFORE UPDATE OR DELETE ON observations
  FOR EACH ROW EXECUTE FUNCTION refuse_observation_change();
