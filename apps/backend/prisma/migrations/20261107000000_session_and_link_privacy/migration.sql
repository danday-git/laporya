BEGIN;

ALTER TABLE "users" ADD COLUMN "auth_version" INTEGER NOT NULL DEFAULT 0;

-- The Related Tickets list applies access rules; historical copies of counterpart numbers did not.
UPDATE "ticket_activities"
SET "new_value" = NULL
WHERE "field_name" = 'related_ticket' AND "action" IN ('LINKED', 'UNLINKED');

UPDATE "notifications" AS n
SET "message" = 'Buka bagian Tiket terkait untuk melihat daftar yang bisa Anda akses.'
FROM "tickets" AS t
WHERE n."ticket_id" = t."id" AND n."kind" = 'TICKET_UPDATED'
  AND n."title" IN (t."ticket_number" || ': tiket terkait ditambahkan', t."ticket_number" || ': tiket terkait dihapus')
  AND n."message" ~ '^HD-[0-9]+$';

COMMIT;
