CREATE TABLE exact_ledger (
	id TEXT PRIMARY KEY,
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	token TEXT,
	micros INTEGER NOT NULL,
	what TEXT NOT NULL,
	payment TEXT,
	lender TEXT,
	service TEXT,
	held INTEGER NOT NULL DEFAULT 0,
	at INTEGER NOT NULL
);
INSERT INTO exact_ledger (id, account, token, micros, what, payment, at)
SELECT id, account, token, cents * 10000, what, payment, at FROM ledger;
DROP TABLE ledger;
ALTER TABLE exact_ledger RENAME TO ledger;
CREATE INDEX ledger_by_account ON ledger (account, at);
CREATE INDEX ledger_by_token ON ledger (token, at);
CREATE INDEX ledger_by_payment ON ledger (payment);
CREATE INDEX ledger_by_lender ON ledger (lender, service, at);

ALTER TABLE shares ADD COLUMN cap INTEGER;

CREATE TABLE borrowed (
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	service TEXT NOT NULL,
	day INTEGER NOT NULL,
	calls INTEGER NOT NULL,
	PRIMARY KEY (account, service, day)
);
