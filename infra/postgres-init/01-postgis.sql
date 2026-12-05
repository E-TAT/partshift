-- Enable PostGIS extension on PostgreSQL initialization
CREATE EXTENSION IF NOT EXISTS postgis;

-- Create GIST geography spatial index on Venue coordinates when the table exists
DO $$
BEGIN
  IF to_regclass('public."Venue"') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS venues_location_gix ON "Venue" USING GIST ((ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography))';
  END IF;
END
$$;
