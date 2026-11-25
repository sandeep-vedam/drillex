-- Lock rows for prefixed number sequences (JC-YYYY-####, DRL-###); see src/common/sequence.ts
CREATE TABLE `SequenceLock` (
    `key` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
