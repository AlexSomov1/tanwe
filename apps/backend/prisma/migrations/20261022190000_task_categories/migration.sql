CREATE TABLE "task_categories" (
    "id" TEXT NOT NULL,
    "pair_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_categories_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "task_categories_pair_id_name_key" ON "task_categories"("pair_id", "name");

ALTER TABLE "task_categories" ADD CONSTRAINT "task_categories_pair_id_fkey"
    FOREIGN KEY ("pair_id") REFERENCES "pairs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "tasks" ADD COLUMN "category_id" TEXT;
CREATE INDEX "tasks_pair_id_category_id_idx" ON "tasks"("pair_id", "category_id");
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_category_id_fkey"
    FOREIGN KEY ("category_id") REFERENCES "task_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
