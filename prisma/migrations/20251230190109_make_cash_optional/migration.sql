-- DropForeignKey
ALTER TABLE "public"."Sale" DROP CONSTRAINT "Sale_cashId_fkey";

-- AlterTable
ALTER TABLE "Sale" ALTER COLUMN "cashId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_cashId_fkey" FOREIGN KEY ("cashId") REFERENCES "CashRegister"("id") ON DELETE SET NULL ON UPDATE CASCADE;
