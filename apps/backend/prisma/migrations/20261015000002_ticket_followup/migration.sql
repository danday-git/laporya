CREATE TABLE ticket_reads (
 ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE ON UPDATE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
 version INTEGER NOT NULL,
 is_unread BOOLEAN NOT NULL DEFAULT false,
 read_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(ticket_id, user_id)
);
CREATE INDEX ticket_reads_user_id_is_unread_idx ON ticket_reads(user_id, is_unread);
CREATE TABLE ticket_reminders (
 id TEXT PRIMARY KEY,
 ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE ON UPDATE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
 due_at TIMESTAMP(3) NOT NULL,
 note TEXT NOT NULL DEFAULT '',
 completed_at TIMESTAMP(3),
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ticket_reminders_user_id_completed_at_due_at_idx ON ticket_reminders(user_id, completed_at, due_at);
CREATE TABLE ticket_links (
 id TEXT PRIMARY KEY,
 source_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE ON UPDATE CASCADE,
 target_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE ON UPDATE CASCADE,
 created_by_id TEXT NOT NULL REFERENCES users(id) ON UPDATE CASCADE,
 relation TEXT NOT NULL DEFAULT 'RELATED',
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT ticket_links_different CHECK (source_id < target_id),
 UNIQUE(source_id, target_id)
);
CREATE INDEX ticket_links_target_id_idx ON ticket_links(target_id);
