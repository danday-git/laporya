CREATE TABLE "workspace_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "sla_enabled" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "sla_policies" (
    "priority" "TicketPriority" NOT NULL,
    "first_response_hours" INTEGER NOT NULL,
    "resolution_hours" INTEGER NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sla_policies_pkey" PRIMARY KEY ("priority"),
    CONSTRAINT "sla_policies_first_response_hours_check" CHECK ("first_response_hours" BETWEEN 1 AND 8760),
    CONSTRAINT "sla_policies_resolution_hours_check" CHECK ("resolution_hours" BETWEEN 1 AND 8760)
);

INSERT INTO "workspace_settings" ("id", "sla_enabled")
VALUES ('default', false)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "sla_policies" ("priority", "first_response_hours", "resolution_hours")
VALUES
    ('LOW', 24, 72),
    ('MEDIUM', 8, 24),
    ('HIGH', 4, 8),
    ('URGENT', 1, 4)
ON CONFLICT ("priority") DO NOTHING;
