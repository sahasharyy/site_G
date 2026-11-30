-- AlterTable
ALTER TABLE "Media" ADD COLUMN     "height" INTEGER,
ADD COLUMN     "mirroredAt" TIMESTAMP(3),
ADD COLUMN     "storageKey" TEXT,
ADD COLUMN     "variants" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "width" INTEGER;

-- CreateIndex
CREATE INDEX "Media_mirroredAt_idx" ON "Media"("mirroredAt");
