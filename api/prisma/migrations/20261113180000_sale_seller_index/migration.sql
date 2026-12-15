-- Sale attribution queries by seller within a company/time range
CREATE INDEX IF NOT EXISTS "sales_companyId_sellerId_createdAt_idx" ON "sales"("companyId", "sellerId", "createdAt");
