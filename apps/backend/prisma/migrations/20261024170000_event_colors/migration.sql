CREATE TYPE "EventColor" AS ENUM ('GREEN', 'FOREST', 'BLUE', 'VIOLET', 'AMBER', 'ROSE');

ALTER TABLE "events" ADD COLUMN "color" "EventColor";
