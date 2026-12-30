CREATE TABLE `Courier` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `baseLocation` JSON NOT NULL,
    `maxDeliveryRadiusKm` DOUBLE NOT NULL,
    `isAvailable` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    UNIQUE INDEX `Courier_userId_key`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Courier` ADD CONSTRAINT `Courier_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `Order` ADD COLUMN `courierId` VARCHAR(191);
CREATE INDEX `Order_courierId_idx` ON `Order`(`courierId`);
ALTER TABLE `Order` ADD CONSTRAINT `Order_courierId_fkey` FOREIGN KEY (`courierId`) REFERENCES `Courier`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `ConversationParticipant` MODIFY `role` ENUM('CUSTOMER', 'STAFF', 'COURIER') NOT NULL;
