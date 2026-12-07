CREATE TABLE "uploaded_photos" (
    "id" TEXT NOT NULL,
    "pair_id" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "uploaded_photos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "uploaded_photos_pair_id_idx" ON "uploaded_photos"("pair_id");

ALTER TABLE "uploaded_photos" ADD CONSTRAINT "uploaded_photos_pair_id_fkey"
FOREIGN KEY ("pair_id") REFERENCES "pairs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
