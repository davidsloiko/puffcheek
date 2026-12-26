DROP TABLE IF EXISTS checks;
DROP TABLE IF EXISTS claims;
DROP TABLE IF EXISTS borrows;
DROP TABLE IF EXISTS borrowed;
DROP TABLE IF EXISTS shares;
DROP TABLE IF EXISTS ledger;
DROP TABLE IF EXISTS topups;
DROP TABLE IF EXISTS calls;
DROP TABLE IF EXISTS marks;
DROP TABLE IF EXISTS keys;
DROP TABLE IF EXISTS tokens;
DROP TABLE IF EXISTS logins;
DROP TABLE IF EXISTS accounts;

CREATE TABLE accounts (
	id TEXT PRIMARY KEY,
	micros INTEGER NOT NULL DEFAULT 0,
	added INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TABLE logins (
	id TEXT PRIMARY KEY,
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	kind TEXT NOT NULL,
	vault TEXT NOT NULL,
	added INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX logins_by_account ON logins (account);

CREATE TABLE tokens (
	id TEXT PRIMARY KEY,
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	vault TEXT NOT NULL,
	sealed TEXT NOT NULL,
	cap INTEGER,
	changes INTEGER NOT NULL,
	used INTEGER,
	added INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX tokens_by_account ON tokens (account);

CREATE TABLE claims (
	id TEXT PRIMARY KEY,
	token TEXT NOT NULL REFERENCES tokens ON DELETE CASCADE,
	sealed TEXT NOT NULL,
	until INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX claims_by_token ON claims (token);

CREATE TABLE keys (
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	service TEXT NOT NULL,
	sealed TEXT NOT NULL,
	added INTEGER NOT NULL,
	PRIMARY KEY (account, service)
) STRICT, WITHOUT ROWID;

CREATE TABLE marks (
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	service TEXT NOT NULL,
	star INTEGER NOT NULL,
	note TEXT,
	PRIMARY KEY (account, service)
) STRICT, WITHOUT ROWID;

CREATE TABLE calls (
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	token TEXT NOT NULL,
	service TEXT NOT NULL,
	status INTEGER NOT NULL,
	micros INTEGER NOT NULL,
	at INTEGER NOT NULL
) STRICT;
CREATE INDEX calls_by_account ON calls (account, at);
CREATE INDEX calls_by_time ON calls (at);

CREATE TABLE shares (
	account TEXT NOT NULL,
	service TEXT NOT NULL,
	sealed TEXT NOT NULL,
	mark TEXT NOT NULL,
	cap INTEGER,
	price INTEGER NOT NULL,
	refused INTEGER,
	rests INTEGER NOT NULL DEFAULT 0,
	checked INTEGER NOT NULL DEFAULT 0,
	added INTEGER NOT NULL,
	PRIMARY KEY (account, service),
	UNIQUE (service, mark),
	FOREIGN KEY (account, service) REFERENCES keys (account, service) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE INDEX shares_by_price ON shares (service, price);

CREATE TABLE borrows (
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	service TEXT NOT NULL,
	most INTEGER NOT NULL,
	PRIMARY KEY (account, service)
) STRICT, WITHOUT ROWID;
CREATE INDEX borrows_by_most ON borrows (service, most);

CREATE TABLE borrowed (
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	service TEXT NOT NULL,
	day INTEGER NOT NULL,
	calls INTEGER NOT NULL,
	PRIMARY KEY (account, service, day)
) STRICT, WITHOUT ROWID;

CREATE TABLE holds (
	id TEXT PRIMARY KEY,
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	token TEXT NOT NULL,
	lender TEXT NOT NULL,
	service TEXT NOT NULL,
	micros INTEGER NOT NULL,
	at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX holds_by_account ON holds (account, token);
CREATE INDEX holds_by_lender ON holds (lender, service);

CREATE TABLE spent (
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	month INTEGER NOT NULL,
	token TEXT NOT NULL,
	micros INTEGER NOT NULL,
	PRIMARY KEY (account, month, token)
) STRICT, WITHOUT ROWID;

CREATE TABLE earned (
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	service TEXT NOT NULL,
	day INTEGER NOT NULL,
	micros INTEGER NOT NULL,
	at INTEGER NOT NULL,
	PRIMARY KEY (account, service, day)
) STRICT, WITHOUT ROWID;

CREATE TABLE topups (
	session TEXT PRIMARY KEY,
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	micros INTEGER NOT NULL,
	payment TEXT UNIQUE,
	paid INTEGER,
	at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX topups_by_account ON topups (account);

CREATE TABLE payments (
	id TEXT PRIMARY KEY,
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	what TEXT NOT NULL,
	micros INTEGER NOT NULL,
	payment TEXT NOT NULL,
	at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX payments_by_account ON payments (account, at);
CREATE INDEX payments_by_payment ON payments (payment);
CREATE INDEX payments_by_time ON payments (at);

CREATE TABLE checks (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	matches INTEGER NOT NULL,
	at INTEGER NOT NULL
) STRICT;
