ALTER TABLE `ProductVariant`
    ADD COLUMN `blocked` BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE `OrderProduct`
    ADD COLUMN `variantId` VARCHAR(191) NULL,
    ADD INDEX `OrderProduct_variantId_idx` (`variantId`),
    ADD CONSTRAINT `OrderProduct_variantId_fkey`
        FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`)
        ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `Movement`
    ADD COLUMN `variantId` VARCHAR(191) NULL,
    ADD INDEX `Movement_variantId_idx` (`variantId`),
    ADD CONSTRAINT `Movement_variantId_fkey`
        FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`)
        ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `ProductionOrder`
    ADD COLUMN `variantId` VARCHAR(191) NULL,
    ADD INDEX `ProductionOrder_variantId_idx` (`variantId`),
    ADD CONSTRAINT `ProductionOrder_variantId_fkey`
        FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`)
        ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `ReorderPoint`
    ADD COLUMN `variantId` VARCHAR(191) NULL,
    ADD INDEX `ReorderPoint_variantId_idx` (`variantId`),
    ADD CONSTRAINT `ReorderPoint_variantId_fkey`
        FOREIGN KEY (`variantId`) REFERENCES `ProductVariant` (`id`)
        ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE `OrderProduct` op
JOIN `ProductVariant` v
    ON v.`productId` = op.`productId`
    AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(v.`label`, '$.default')), JSON_UNQUOTE(v.`label`)) = op.`variantLabel`
SET op.`variantId` = v.`id`
WHERE op.`variantLabel` IS NOT NULL
    AND (
        SELECT COUNT(*)
        FROM `ProductVariant` candidate
        WHERE candidate.`productId` = op.`productId`
            AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(candidate.`label`, '$.default')), JSON_UNQUOTE(candidate.`label`)) = op.`variantLabel`
    ) = 1;

UPDATE `Movement` m
JOIN `ProductVariant` v
    ON v.`productId` = m.`productId`
    AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(v.`label`, '$.default')), JSON_UNQUOTE(v.`label`)) = m.`variantLabel`
SET m.`variantId` = v.`id`
WHERE m.`variantLabel` IS NOT NULL
    AND (
        SELECT COUNT(*)
        FROM `ProductVariant` candidate
        WHERE candidate.`productId` = m.`productId`
            AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(candidate.`label`, '$.default')), JSON_UNQUOTE(candidate.`label`)) = m.`variantLabel`
    ) = 1;

UPDATE `ProductionOrder` po
JOIN `ProductVariant` v
    ON v.`productId` = po.`productId`
    AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(v.`label`, '$.default')), JSON_UNQUOTE(v.`label`)) = po.`variantLabel`
SET po.`variantId` = v.`id`
WHERE (
        SELECT COUNT(*)
        FROM `ProductVariant` candidate
        WHERE candidate.`productId` = po.`productId`
            AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(candidate.`label`, '$.default')), JSON_UNQUOTE(candidate.`label`)) = po.`variantLabel`
    ) = 1;

UPDATE `ReorderPoint` rp
JOIN `ProductVariant` v
    ON v.`productId` = rp.`productId`
    AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(v.`label`, '$.default')), JSON_UNQUOTE(v.`label`)) = rp.`variantLabel`
SET rp.`variantId` = v.`id`
WHERE (
        SELECT COUNT(*)
        FROM `ProductVariant` candidate
        WHERE candidate.`productId` = rp.`productId`
            AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(candidate.`label`, '$.default')), JSON_UNQUOTE(candidate.`label`)) = rp.`variantLabel`
    ) = 1;

CREATE OR REPLACE VIEW `view_stock_free_balance` AS
SELECT
    m.`productId`,
    m.`variantId`,
    m.`variantLabel`,
    m.`locationId`,
    SUM(CASE
        WHEN m.`type` IN ('PURCHASE', 'PRODUCTION', 'MOVE_IN', 'RETURN') THEN m.`quantity`
        WHEN m.`type` IN ('SALE', 'WRITE_OFF', 'MOVE_OUT') THEN -m.`quantity`
        ELSE 0
    END) AS `physical_balance`,
    (
        SELECT COALESCE(SUM(op.`quantity`), 0)
        FROM `OrderProduct` op
        JOIN `Order` o ON op.`orderId` = o.`id`
        WHERE op.`productId` = m.`productId`
            AND (
                (m.`variantId` IS NOT NULL AND op.`variantId` = m.`variantId`)
                OR (m.`variantId` IS NULL AND op.`variantId` IS NULL AND op.`variantLabel` <=> m.`variantLabel`)
            )
            AND o.`locationId` = m.`locationId`
            AND o.`status` IN ('DRAFT', 'CONFIRMED', 'IN_PRODUCTION')
    ) AS `reserved_balance`
FROM `Movement` m
JOIN `Product` p ON m.`productId` = p.`id`
WHERE p.`isPublic` = true
GROUP BY m.`productId`, m.`variantId`, m.`variantLabel`, m.`locationId`;
