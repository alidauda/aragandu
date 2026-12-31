-- Sales by the kg (broilers, processed chicken, fish) can be 1.6 kg, so an
-- invoice's quantity holds decimals. Existing whole numbers are kept as they are.
ALTER TABLE "invoices" ALTER COLUMN "qty" SET DATA TYPE DOUBLE PRECISION;
