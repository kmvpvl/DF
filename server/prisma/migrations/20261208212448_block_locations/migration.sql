/*
  Warnings:

  - A unique constraint covering the columns `[name]` on the table `Company` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE `Company` ADD COLUMN `blocked` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `Location` ADD COLUMN `blocked` BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX `Company_name_key` ON `Company`(`name`);
