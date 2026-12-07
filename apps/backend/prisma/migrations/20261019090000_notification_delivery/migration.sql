CREATE TYPE "NotificationKind" AS ENUM ('EVENT_REMINDER', 'NEW_TASK', 'TASK_COMPLETED', 'NEW_WISHLIST_ITEM', 'GROWTH_STAGE_CHANGED');

ALTER TABLE "event_reminders" ADD COLUMN "recipient_id" TEXT NOT NULL;
DROP INDEX "event_reminders_event_id_occurrence_at_key";
CREATE UNIQUE INDEX "event_reminders_event_id_occurrence_at_recipient_id_key" ON "event_reminders"("event_id", "occurrence_at", "recipient_id");
ALTER TABLE "event_reminders" ADD CONSTRAINT "event_reminders_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "notification_deliveries" (
    "id" TEXT NOT NULL,
    "kind" "NotificationKind" NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "recipient_id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "event_id" TEXT,
    "occurrence_at" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_until" TIMESTAMP(3),
    "processed_at" TIMESTAMP(3),
    "sent_at" TIMESTAMP(3),
    "last_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notification_deliveries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "notification_deliveries_dedupe_key_key" ON "notification_deliveries"("dedupe_key");
CREATE INDEX "notification_deliveries_processed_at_next_attempt_at_idx" ON "notification_deliveries"("processed_at", "next_attempt_at");
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
