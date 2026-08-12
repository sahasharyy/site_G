/*
  Warnings:

  - You are about to drop the column `lowQty` on the `Product` table. All the data in the column will be lost.
  - You are about to drop the column `stockStatus` on the `Product` table. All the data in the column will be lost.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Product" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "categoryId" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "nameUa" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "lineUa" TEXT NOT NULL,
    "lineEn" TEXT NOT NULL,
    "descUa" TEXT NOT NULL,
    "descEn" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "saleRate" REAL,
    "popularity" INTEGER NOT NULL DEFAULT 50,
    "badge" TEXT,
    "unit" TEXT,
    "stockQty" INTEGER NOT NULL DEFAULT 25,
    "preorder" BOOLEAN NOT NULL DEFAULT false,
    "warrantyEligible" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Product_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Product" ("badge", "categoryId", "createdAt", "descEn", "descUa", "id", "lineEn", "lineUa", "nameEn", "nameUa", "popularity", "price", "saleRate", "sku", "unit", "updatedAt", "warrantyEligible") SELECT "badge", "categoryId", "createdAt", "descEn", "descUa", "id", "lineEn", "lineUa", "nameEn", "nameUa", "popularity", "price", "saleRate", "sku", "unit", "updatedAt", "warrantyEligible" FROM "Product";
DROP TABLE "Product";
ALTER TABLE "new_Product" RENAME TO "Product";
CREATE INDEX "Product_categoryId_idx" ON "Product"("categoryId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
