ALTER TABLE `Location`
  ADD COLUMN `productionSiteLocationId` VARCHAR(191) NULL,
  ADD INDEX `Location_productionSiteLocationId_idx`(`productionSiteLocationId`);

ALTER TABLE `Location`
  ADD CONSTRAINT `Location_productionSiteLocationId_fkey`
  FOREIGN KEY (`productionSiteLocationId`) REFERENCES `Location`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE `ProductionOrder` (
  `id` VARCHAR(191) NOT NULL,
  `orderNumber` VARCHAR(191) NOT NULL,
  `status` ENUM('DRAFT', 'PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'PLANNED',
  `productId` VARCHAR(191) NOT NULL,
  `variantLabel` VARCHAR(191) NOT NULL,
  `plannedQuantity` DOUBLE NOT NULL,
  `actualQuantity` DOUBLE NULL,
  `locationId` VARCHAR(191) NOT NULL,
  `destinationLocationId` VARCHAR(191) NULL,
  `processMapName` VARCHAR(191) NULL,
  `notes` VARCHAR(191) NULL,
  `dueAt` DATETIME(3) NULL,
  `readyAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,

  UNIQUE INDEX `ProductionOrder_orderNumber_key`(`orderNumber`),
  INDEX `ProductionOrder_locationId_idx`(`locationId`),
  INDEX `ProductionOrder_destinationLocationId_idx`(`destinationLocationId`),
  INDEX `ProductionOrder_status_idx`(`status`),
  INDEX `ProductionOrder_dueAt_idx`(`dueAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `ProductionOrder`
  ADD CONSTRAINT `ProductionOrder_productId_fkey`
  FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT `ProductionOrder_locationId_fkey`
  FOREIGN KEY (`locationId`) REFERENCES `Location`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT `ProductionOrder_destinationLocationId_fkey`
  FOREIGN KEY (`destinationLocationId`) REFERENCES `Location`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE `ReorderPoint` (
  `id` VARCHAR(191) NOT NULL,
  `locationId` VARCHAR(191) NOT NULL,
  `productId` VARCHAR(191) NOT NULL,
  `variantLabel` VARCHAR(191) NOT NULL,
  `minQuantity` DOUBLE NOT NULL,
  `targetQuantity` DOUBLE NULL,
  `minOrderQuantity` DOUBLE NULL,
  `leadTimeHours` INTEGER NULL,
  `isActive` BOOLEAN NOT NULL DEFAULT true,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,

  UNIQUE INDEX `ReorderPoint_locationId_productId_variantLabel_key`(`locationId`, `productId`, `variantLabel`),
  INDEX `ReorderPoint_productId_idx`(`productId`),
  INDEX `ReorderPoint_isActive_idx`(`isActive`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `ReorderPoint`
  ADD CONSTRAINT `ReorderPoint_locationId_fkey`
  FOREIGN KEY (`locationId`) REFERENCES `Location`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT `ReorderPoint_productId_fkey`
  FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
