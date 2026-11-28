BEGIN;

CREATE TABLE "ticket_resolutions" (
  "ticket_id" TEXT PRIMARY KEY REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "resolved_at" TIMESTAMP(3) NOT NULL,
  "priority" "TicketPriority" NOT NULL
);
CREATE INDEX "ticket_resolutions_resolved_at_idx" ON "ticket_resolutions" ("resolved_at");

-- Keep the earliest recorded completion, even if a ticket has since reopened.
WITH first_events AS (
  SELECT a."ticket_id", min(a."created_at") AS "resolved_at"
  FROM "ticket_activities" a JOIN "tickets" t ON t."id" = a."ticket_id"
  WHERE a."action" = 'UPDATED' AND a."field_name" = 'status'
    AND a."new_value" = 'RESOLVED' AND a."created_at" >= t."created_at"
  GROUP BY a."ticket_id"
), first_resolution AS (
  SELECT t."id", t."priority", LEAST(
    CASE WHEN t."resolved_at" >= t."created_at" THEN t."resolved_at" END, e."resolved_at"
  ) AS "resolved_at"
  FROM "tickets" t LEFT JOIN first_events e ON e."ticket_id" = t."id"
), later_priority AS (
  SELECT DISTINCT ON (a."ticket_id") a."ticket_id", a."old_value"::"TicketPriority" AS "priority"
  FROM "ticket_activities" a JOIN first_resolution r ON r."id" = a."ticket_id"
  WHERE a."field_name" = 'priority' AND a."created_at" > r."resolved_at"
    AND a."old_value" IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')
  ORDER BY a."ticket_id", a."created_at", a."id"
)
INSERT INTO "ticket_resolutions" ("ticket_id", "resolved_at", "priority")
SELECT r."id", r."resolved_at", COALESCE(p."priority", r."priority")
FROM first_resolution r LEFT JOIN later_priority p ON p."ticket_id" = r."id"
WHERE r."resolved_at" IS NOT NULL;

CREATE TABLE "saved_ticket_filters" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "scope" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "params" JSONB NOT NULL
);
CREATE UNIQUE INDEX "saved_ticket_filters_user_id_scope_name_key" ON "saved_ticket_filters" ("user_id", "scope", "name");

CREATE TABLE "ticket_attachments" (
  "id" TEXT PRIMARY KEY,
  "ticket_id" TEXT NOT NULL REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "storage_key" TEXT NOT NULL,
  "original_name" TEXT NOT NULL,
  "mime_type" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "width" INTEGER NOT NULL,
  "height" INTEGER NOT NULL,
  "position" INTEGER NOT NULL
);
CREATE UNIQUE INDEX "ticket_attachments_storage_key_key" ON "ticket_attachments" ("storage_key");
CREATE INDEX "ticket_attachments_ticket_id_position_idx" ON "ticket_attachments" ("ticket_id", "position");

COMMIT;
