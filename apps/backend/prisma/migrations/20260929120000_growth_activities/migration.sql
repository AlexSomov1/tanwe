CREATE TYPE "GrowthActivityKind" AS ENUM ('TASK_CREATED', 'TASK_COMPLETED', 'SHARED_EVENT_CREATED');

CREATE TABLE "growth_activities" (
    "id" TEXT NOT NULL,
    "pair_id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "kind" "GrowthActivityKind" NOT NULL,
    "source_id" TEXT NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "growth_activities_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "growth_activities_kind_source_id_key" ON "growth_activities"("kind", "source_id");
CREATE INDEX "growth_activities_pair_id_occurred_at_idx" ON "growth_activities"("pair_id", "occurred_at");

ALTER TABLE "growth_activities" ADD CONSTRAINT "growth_activities_pair_id_fkey"
  FOREIGN KEY ("pair_id") REFERENCES "pairs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Recover every milestone still represented by existing rows. Actions on
-- records deleted before this migration cannot be reconstructed.
INSERT INTO "growth_activities" ("id", "pair_id", "actor_id", "kind", "source_id", "occurred_at")
SELECT 'task-created-' || "id", "pair_id", "created_by", 'TASK_CREATED'::"GrowthActivityKind", "id", "created_at"
FROM "tasks";

INSERT INTO "growth_activities" ("id", "pair_id", "actor_id", "kind", "source_id", "occurred_at")
SELECT 'task-completed-' || "id", "pair_id", "completed_by", 'TASK_COMPLETED'::"GrowthActivityKind", "id", "completed_at"
FROM "tasks" WHERE "completed_at" IS NOT NULL AND "completed_by" IS NOT NULL;

INSERT INTO "growth_activities" ("id", "pair_id", "actor_id", "kind", "source_id", "occurred_at")
SELECT 'event-created-' || "id", "pair_id", "created_by", 'SHARED_EVENT_CREATED'::"GrowthActivityKind", "id", "created_at"
FROM "events" WHERE "owner_id" IS NULL;
