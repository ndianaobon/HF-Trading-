-- Lets staff exempt individual users from the WC code (the global switch is the withdrawal.wcCode setting).
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "withdrawalCodeRequired" BOOLEAN NOT NULL DEFAULT true;
