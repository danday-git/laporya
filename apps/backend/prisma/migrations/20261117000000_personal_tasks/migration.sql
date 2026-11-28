BEGIN;

CREATE TYPE "TaskStatus" AS ENUM ('TODO', 'IN_PROGRESS', 'DONE');
CREATE TYPE "TaskPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

CREATE TABLE "personal_tasks" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "title" TEXT NOT NULL,
  "source_url" TEXT,
  "scheduled_start" TIMESTAMP(3),
  "scheduled_end" TIMESTAMP(3),
  "reminder_minutes" INTEGER,
  "reminder_notified_at" TIMESTAMP(3),
  "status" "TaskStatus" NOT NULL DEFAULT 'TODO',
  "priority" "TaskPriority" NOT NULL DEFAULT 'MEDIUM',
  "actual_duration_seconds" INTEGER NOT NULL DEFAULT 0,
  "timer_started_at" TIMESTAMP(3),
  "completed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "personal_tasks_schedule_pair_check" CHECK (("scheduled_start" IS NULL) = ("scheduled_end" IS NULL)),
  CONSTRAINT "personal_tasks_schedule_order_check" CHECK ("scheduled_start" IS NULL OR "scheduled_start" < "scheduled_end"),
  CONSTRAINT "personal_tasks_reminder_check" CHECK ("reminder_minutes" IS NULL OR ("reminder_minutes" BETWEEN 1 AND 525600 AND "scheduled_start" IS NOT NULL)),
  CONSTRAINT "personal_tasks_duration_check" CHECK ("actual_duration_seconds" >= 0)
);

CREATE INDEX "personal_tasks_user_id_scheduled_start_idx" ON "personal_tasks"("user_id", "scheduled_start");
CREATE INDEX "personal_tasks_user_id_status_idx" ON "personal_tasks"("user_id", "status");
CREATE UNIQUE INDEX "personal_tasks_one_active_timer_per_user_idx" ON "personal_tasks"("user_id") WHERE "timer_started_at" IS NOT NULL;

COMMIT;
