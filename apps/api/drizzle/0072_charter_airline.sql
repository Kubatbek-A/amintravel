-- By hand (stage 10, part 34b): the tours of each direction of the night's calendar (`tours`: their
-- SAMO ids and names - the AI's search asks the supplier for the tours of a charter or of an airline
-- by `TOURS`). drizzle-kit wrote the column; IF NOT EXISTS - run again it changes nothing.
ALTER TABLE "destination_calendar" ADD COLUMN IF NOT EXISTS "tours" jsonb DEFAULT '[]'::jsonb NOT NULL;
