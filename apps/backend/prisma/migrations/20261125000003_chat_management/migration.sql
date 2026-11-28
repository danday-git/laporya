BEGIN;

ALTER TABLE "chat_threads"
  ADD COLUMN "owner_id" TEXT REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD COLUMN "deleted_at" TIMESTAMP(3);
ALTER TABLE "chat_members"
  ADD COLUMN "joined_after_sequence" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "archived_at" TIMESTAMP(3);
ALTER TABLE "chat_messages"
  ADD COLUMN "edited_at" TIMESTAMP(3),
  ADD COLUMN "deleted_at" TIMESTAMP(3);

-- Earlier groups did not store the creator. Prefer an active member who wrote first.
UPDATE "chat_threads" t
SET "owner_id" = (
  SELECT m."user_id"
  FROM "chat_members" m
  JOIN "users" u ON u."id" = m."user_id"
  LEFT JOIN LATERAL (
    SELECT min(p."sequence") AS first_message
    FROM "chat_messages" p
    WHERE p."thread_id" = t."id" AND p."author_id" = m."user_id"
  ) p ON true
  WHERE m."thread_id" = t."id"
  ORDER BY (u."is_active" AND u."deleted_at" IS NULL) DESC, p.first_message NULLS LAST, m."user_id"
  LIMIT 1
)
WHERE t."title" IS NOT NULL;

ALTER TABLE "chat_threads" ADD CONSTRAINT "chat_threads_group_owner_check"
  CHECK (("title" IS NULL) = ("owner_id" IS NULL) AND ("deleted_at" IS NULL OR "owner_id" IS NOT NULL));

COMMIT;
