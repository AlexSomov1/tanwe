-- Existing events remain shared.
ALTER TABLE "events" ADD COLUMN "owner_id" TEXT;

CREATE INDEX "events_pair_id_owner_id_idx" ON "events"("pair_id", "owner_id");

ALTER TABLE "events" ADD CONSTRAINT "events_owner_id_fkey"
  FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
