BEGIN IMMEDIATE;
CREATE TABLE sensors (
  station TEXT NOT NULL, sensor TEXT NOT NULL, unit TEXT NOT NULL, variable TEXT NOT NULL,
  PRIMARY KEY(station,sensor)
) STRICT;
CREATE TABLE observations (
  station TEXT NOT NULL, sensor TEXT NOT NULL, raw TEXT NOT NULL, observed TEXT,
  value REAL NOT NULL, provider_received TEXT, qc INTEGER, first_seen TEXT NOT NULL, last_seen TEXT NOT NULL,
  conflict INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(station,sensor,raw),
  FOREIGN KEY(station,sensor) REFERENCES sensors(station,sensor)
) STRICT;
CREATE INDEX by_observed ON observations(station,sensor,observed DESC);
CREATE INDEX by_receipt ON observations(station,sensor,first_seen DESC,raw DESC);
CREATE INDEX by_age ON observations(coalesce(observed,first_seen));
CREATE TABLE discrepancies (
  station TEXT NOT NULL, sensor TEXT NOT NULL, raw TEXT NOT NULL, other_value REAL NOT NULL, found TEXT NOT NULL,
  PRIMARY KEY(station,sensor,raw,other_value),
  FOREIGN KEY(station,sensor,raw) REFERENCES observations(station,sensor,raw) ON DELETE CASCADE
) STRICT;
CREATE TABLE forecast (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL CHECK(json_valid(payload))) STRICT;
CREATE TABLE sync (id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload))) STRICT;
PRAGMA user_version=1;
COMMIT;
