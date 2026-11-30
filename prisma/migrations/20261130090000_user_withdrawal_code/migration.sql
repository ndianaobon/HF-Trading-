-- Withdrawal confirmation ("WC") code issued by staff and required to request a withdrawal.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "withdrawalCode" TEXT;
