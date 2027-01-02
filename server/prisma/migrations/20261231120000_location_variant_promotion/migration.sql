ALTER TABLE `LocationVariantConfig`
    ADD COLUMN `individualCompareAtPrice` DOUBLE NULL,
    ADD COLUMN `legalEntityCompareAtPrice` DOUBLE NULL,
    ADD COLUMN `discountEndsAt` DATETIME(3) NULL;
