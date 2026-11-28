ALTER TABLE "exchange_connections" ADD COLUMN "last_sync_at" timestamp with time zone;

UPDATE "exchange_connections"
SET "status" = 'saved'
WHERE "exchange" = 'binance' AND "status" = 'connected';