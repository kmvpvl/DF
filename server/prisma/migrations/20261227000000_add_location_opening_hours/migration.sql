ALTER TABLE `Location`
    ADD COLUMN `openingHours` JSON NULL,
    ADD COLUMN `isManuallyPaused` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `pausedUntil` DATETIME(3) NULL,
    ADD COLUMN `openingBufferMinutes` INTEGER NOT NULL DEFAULT 45,
    ADD COLUMN `closingCutoffMinutes` INTEGER NOT NULL DEFAULT 30;
