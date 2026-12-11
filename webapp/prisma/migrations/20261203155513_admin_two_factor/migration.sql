-- AlterTable
ALTER TABLE "AdminUser" ADD COLUMN     "totpEnabledAt" TIMESTAMP(3),
ADD COLUMN     "totpLastStep" INTEGER,
ADD COLUMN     "totpPendingSecret" TEXT,
ADD COLUMN     "totpSecret" TEXT;

-- Two-factor sign-in is required of every account from this release on.
-- Sessions opened with a password alone end here, so nobody keeps working
-- on a sign-in that would no longer be enough.
DELETE FROM "AdminSession";
