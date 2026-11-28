BEGIN;

ALTER TABLE "chat_threads"
  ADD COLUMN "announcement" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "pinned_message_id" TEXT REFERENCES "chat_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "chat_events" (
  "id" TEXT PRIMARY KEY,
  "thread_id" TEXT NOT NULL REFERENCES "chat_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "creator_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "starts_at" TIMESTAMP(3) NOT NULL,
  "ends_at" TIMESTAMP(3) NOT NULL,
  "reminder_minutes" INTEGER NOT NULL,
  "reminder_at" TIMESTAMP(3) NOT NULL,
  "notify_all" BOOLEAN NOT NULL,
  "recipient_ids" TEXT[] NOT NULL,
  CONSTRAINT "chat_event_dates_ordered" CHECK ("ends_at" > "starts_at")
);

CREATE INDEX "chat_events_thread_id_starts_at_idx" ON "chat_events"("thread_id", "starts_at");
CREATE INDEX "chat_events_reminder_at_idx" ON "chat_events"("reminder_at");

ALTER TABLE "notifications"
  ALTER COLUMN "ticket_id" DROP NOT NULL,
  ADD COLUMN "chat_event_id" TEXT REFERENCES "chat_events"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "notifications_one_topic" CHECK (("ticket_id" IS NULL) <> ("chat_event_id" IS NULL));
CREATE UNIQUE INDEX "notifications_chat_event_id_recipient_id_key" ON "notifications"("chat_event_id", "recipient_id");

COMMIT;
