-- CreateEnum
CREATE TYPE "RequestAccessAction" AS ENUM ('VIEW', 'STATUS_CHANGE', 'ERASE', 'EXPIRE', 'DELETE');

-- AlterTable
ALTER TABLE "OrderRequest" ADD COLUMN     "anonymizedAt" TIMESTAMP(3),
ALTER COLUMN "name" DROP NOT NULL,
ALTER COLUMN "phone" DROP NOT NULL;

-- CreateTable
CREATE TABLE "RequestAccess" (
    "id" TEXT NOT NULL,
    "requestId" TEXT,
    "requestNo" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "action" "RequestAccessAction" NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" TEXT,

    CONSTRAINT "RequestAccess_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RequestAccess_requestId_idx" ON "RequestAccess"("requestId");

-- CreateIndex
CREATE INDEX "RequestAccess_at_idx" ON "RequestAccess"("at");

-- CreateIndex
CREATE INDEX "RequestAccess_actor_idx" ON "RequestAccess"("actor");

-- CreateIndex
CREATE INDEX "OrderRequest_anonymizedAt_idx" ON "OrderRequest"("anonymizedAt");

-- AddForeignKey
ALTER TABLE "RequestAccess" ADD CONSTRAINT "RequestAccess_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "OrderRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
