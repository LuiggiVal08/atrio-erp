-- T1b: add geo fields to addresses and partner_addresses
CREATE TYPE "GeoPrecision" AS ENUM ('EXACT', 'CITY', 'STATE', 'MANUAL', 'NONE');

ALTER TABLE "addresses"
  ADD COLUMN "latitude" DOUBLE PRECISION,
  ADD COLUMN "longitude" DOUBLE PRECISION,
  ADD COLUMN "geo_precision" "GeoPrecision",
  ADD COLUMN "geocoded_at" TIMESTAMP(3);

ALTER TABLE "partner_addresses"
  ADD COLUMN "latitude" DOUBLE PRECISION,
  ADD COLUMN "longitude" DOUBLE PRECISION,
  ADD COLUMN "geo_precision" "GeoPrecision",
  ADD COLUMN "geocoded_at" TIMESTAMP(3);