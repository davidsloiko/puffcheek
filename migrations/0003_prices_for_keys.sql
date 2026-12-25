DROP TABLE shares;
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
);

CREATE TABLE borrows (
	account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
	service TEXT NOT NULL,
	most INTEGER NOT NULL,
	PRIMARY KEY (account, service)
);
ALTER TABLE accounts DROP COLUMN borrows;
