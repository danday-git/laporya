BEGIN;

CREATE TABLE "chat_threads" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "direct_key" TEXT,
  "title" TEXT,
  "message_count" INTEGER NOT NULL DEFAULT 0,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "chat_threads_kind_check" CHECK (("direct_key" IS NULL) <> ("title" IS NULL))
);
CREATE UNIQUE INDEX "chat_threads_direct_key_key" ON "chat_threads"("direct_key");

CREATE TABLE "chat_members" (
  "thread_id" TEXT NOT NULL REFERENCES "chat_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "last_read_sequence" INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY ("thread_id", "user_id")
);
CREATE INDEX "chat_members_user_id_idx" ON "chat_members"("user_id");

CREATE TABLE "chat_messages" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "thread_id" TEXT NOT NULL REFERENCES "chat_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "author_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "client_id" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "body" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "chat_messages_thread_id_sequence_key" ON "chat_messages"("thread_id", "sequence");
CREATE UNIQUE INDEX "chat_messages_thread_id_author_id_client_id_key" ON "chat_messages"("thread_id", "author_id", "client_id");

COMMIT;
