ALTER TABLE `ProcessMap`
    ADD COLUMN `variantId` VARCHAR(191) NULL;

UPDATE `ProcessMap` pm
JOIN `ProductVariant` pv
    ON pv.`productId` = pm.`productId`
    AND pv.`id` = (
        SELECT MIN(candidate.`id`)
        FROM `ProductVariant` candidate
        WHERE candidate.`productId` = pm.`productId`
    )
SET pm.`variantId` = pv.`id`;

ALTER TABLE `ProcessMap`
    DROP FOREIGN KEY `ProcessMap_productId_fkey`,
    DROP COLUMN `productId`,
    ADD INDEX `ProcessMap_variantId_idx` (`variantId`),
    ADD CONSTRAINT `ProcessMap_variantId_fkey`
        FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`)
        ON DELETE SET NULL ON UPDATE CASCADE;
