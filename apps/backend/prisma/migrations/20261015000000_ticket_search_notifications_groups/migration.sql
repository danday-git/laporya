CREATE TABLE team_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX team_groups_name_casefold_key ON team_groups (lower(name));

CREATE TABLE team_group_members (
  group_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  CONSTRAINT team_group_members_pkey PRIMARY KEY (group_id, user_id),
  CONSTRAINT team_group_members_group_id_fkey FOREIGN KEY (group_id) REFERENCES team_groups(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT team_group_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX team_group_members_user_id_idx ON team_group_members(user_id);

CREATE TABLE ticket_participants (
  ticket_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ticket_participants_pkey PRIMARY KEY (ticket_id, user_id),
  CONSTRAINT ticket_participants_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT ticket_participants_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX ticket_participants_user_id_idx ON ticket_participants(user_id);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at TIMESTAMP(3),
  recipient_id TEXT NOT NULL,
  actor_id TEXT,
  ticket_id TEXT NOT NULL,
  CONSTRAINT notifications_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT notifications_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT notifications_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX notifications_recipient_id_read_at_created_at_idx ON notifications(recipient_id, read_at, created_at);
