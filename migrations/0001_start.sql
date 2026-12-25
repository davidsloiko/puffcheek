CREATE TABLE accounts (
	id TEXT PRIMARY KEY,
	borrows INTEGER NOT NULL DEFAULT 0,
	added INTEGER NOT NULL
);

CREATE TABLE logins (
	id TEXT PRIMARY KEY,
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	kind TEXT NOT NULL,
	vault TEXT NOT NULL,
	added INTEGER NOT NULL
);
CREATE INDEX logins_by_account ON logins (account);

CREATE TABLE tokens (
	id TEXT PRIMARY KEY,
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	vault TEXT NOT NULL,
	sealed TEXT NOT NULL,
	cap INTEGER,
	added INTEGER NOT NULL
);
CREATE INDEX tokens_by_account ON tokens (account);

CREATE TABLE keys (
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	service TEXT NOT NULL,
	sealed TEXT NOT NULL,
	added INTEGER NOT NULL,
	PRIMARY KEY (account, service)
);

CREATE TABLE marks (
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	service TEXT NOT NULL,
	star INTEGER NOT NULL,
	note TEXT,
	PRIMARY KEY (account, service)
);

CREATE TABLE calls (
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	token TEXT NOT NULL,
	service TEXT NOT NULL,
	status INTEGER NOT NULL,
	at INTEGER NOT NULL
);
CREATE INDEX calls_by_account ON calls (account, at);
CREATE INDEX calls_by_token ON calls (token, at);
CREATE INDEX calls_by_time ON calls (at);

CREATE TABLE topups (
	id TEXT PRIMARY KEY,
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	cents INTEGER NOT NULL,
	session TEXT NOT NULL UNIQUE,
	payment TEXT UNIQUE,
	paid INTEGER,
	at INTEGER NOT NULL
);
CREATE INDEX topups_by_account ON topups (account);

CREATE TABLE ledger (
	id TEXT PRIMARY KEY,
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	token TEXT,
	cents INTEGER NOT NULL,
	what TEXT NOT NULL,
	payment TEXT,
	at INTEGER NOT NULL
);
CREATE INDEX ledger_by_account ON ledger (account, at);
CREATE INDEX ledger_by_token ON ledger (token, at);
CREATE INDEX ledger_by_payment ON ledger (payment);

CREATE TABLE shares (
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	service TEXT NOT NULL,
	sealed TEXT NOT NULL,
	mark TEXT NOT NULL,
	refused INTEGER,
	checked INTEGER NOT NULL DEFAULT 0,
	added INTEGER NOT NULL,
	PRIMARY KEY (account, service),
	UNIQUE (service, mark)
);
