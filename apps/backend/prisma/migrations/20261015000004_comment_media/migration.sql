ALTER TABLE "comments" ADD COLUMN "quoted_comment_id" TEXT,
  ADD COLUMN "has_quote" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "client_request_id" TEXT;
ALTER TABLE "comments" ADD CONSTRAINT "comments_quoted_comment_id_fkey"
  FOREIGN KEY ("quoted_comment_id") REFERENCES "comments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "comments_author_id_client_request_id_key" ON "comments"("author_id", "client_request_id");
CREATE INDEX "comments_quoted_comment_id_idx" ON "comments"("quoted_comment_id");
CREATE INDEX "comments_ticket_id_created_at_id_idx" ON "comments"("ticket_id", "created_at", "id");
CREATE TABLE "comment_attachments" (
  "id" TEXT NOT NULL,
  "comment_id" TEXT NOT NULL,
  "storage_key" TEXT NOT NULL,
  "original_name" TEXT NOT NULL,
  "mime_type" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "width" INTEGER NOT NULL,
  "height" INTEGER NOT NULL,
  "position" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "comment_attachments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "comment_attachments_comment_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "comments"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "comment_attachments_storage_key_key" ON "comment_attachments"("storage_key");
CREATE INDEX "comment_attachments_comment_id_position_idx" ON "comment_attachments"("comment_id", "position");
