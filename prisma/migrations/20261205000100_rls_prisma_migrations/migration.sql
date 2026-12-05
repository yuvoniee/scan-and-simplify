-- Prisma's own bookkeeping table also lives in "public": keep it out of Supabase's public API too.
ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY;
