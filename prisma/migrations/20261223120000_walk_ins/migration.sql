-- Admins can switch walk-in sales off (registered buyers only).
ALTER TABLE "settings" ADD COLUMN     "walkIns" BOOLEAN NOT NULL DEFAULT true;
