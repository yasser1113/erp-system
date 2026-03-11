CREATE TABLE `inventory_adjustment_lines` (
	`id` int AUTO_INCREMENT NOT NULL,
	`adjustmentId` int NOT NULL,
	`productId` int NOT NULL,
	`unitId` int NOT NULL,
	`unitName` varchar(100),
	`unitConversionRatio` decimal(15,6) NOT NULL DEFAULT '1',
	`quantity` decimal(15,4) NOT NULL,
	`baseQuantity` decimal(15,4) NOT NULL,
	`costSnapshot` decimal(15,4) DEFAULT '0',
	`lineValue` decimal(15,4) DEFAULT '0',
	`notes` text,
	`sortOrder` int DEFAULT 0,
	CONSTRAINT `inventory_adjustment_lines_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `inventory_adjustments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`adjustmentNumber` varchar(30) NOT NULL,
	`warehouseId` int NOT NULL,
	`adjustmentDate` bigint NOT NULL,
	`type` enum('add','issue','disposal') NOT NULL,
	`reason` varchar(500) NOT NULL,
	`notes` text,
	`status` enum('draft','posted','reversed') NOT NULL DEFAULT 'draft',
	`isReversed` boolean NOT NULL DEFAULT false,
	`reversalOf` int,
	`reversedBy` int,
	`reversedAt` bigint,
	`postedBy` int,
	`postedAt` bigint,
	`journalEntryId` int,
	`totalValue` decimal(15,4) DEFAULT '0',
	`createdBy` int,
	`createdAt` bigint,
	`updatedAt` bigint,
	CONSTRAINT `inventory_adjustments_id` PRIMARY KEY(`id`),
	CONSTRAINT `inventory_adjustments_adjustmentNumber_unique` UNIQUE(`adjustmentNumber`)
);
--> statement-breakpoint
CREATE TABLE `stock_count_lines` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionId` int NOT NULL,
	`productId` int NOT NULL,
	`unitId` int NOT NULL,
	`unitName` varchar(100),
	`unitConversionRatio` decimal(15,6) NOT NULL DEFAULT '1',
	`systemQty` decimal(15,4) NOT NULL DEFAULT '0',
	`physicalQty` decimal(15,4),
	`differenceQty` decimal(15,4) DEFAULT '0',
	`costSnapshot` decimal(15,4) DEFAULT '0',
	`adjustmentValue` decimal(15,4) DEFAULT '0',
	`reason` varchar(500),
	`sortOrder` int DEFAULT 0,
	CONSTRAINT `stock_count_lines_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `stock_count_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionNumber` varchar(30) NOT NULL,
	`warehouseId` int NOT NULL,
	`countDate` bigint NOT NULL,
	`notes` text,
	`status` enum('draft','counting','posted','reversed') NOT NULL DEFAULT 'draft',
	`freezePosting` boolean NOT NULL DEFAULT false,
	`isReversed` boolean NOT NULL DEFAULT false,
	`reversalOf` int,
	`reversedBy` int,
	`reversedAt` bigint,
	`postedBy` int,
	`postedAt` bigint,
	`journalEntryId` int,
	`createdBy` int,
	`createdAt` bigint,
	`updatedAt` bigint,
	CONSTRAINT `stock_count_sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `stock_count_sessions_sessionNumber_unique` UNIQUE(`sessionNumber`)
);
--> statement-breakpoint
CREATE TABLE `warehouse_transfer_lines` (
	`id` int AUTO_INCREMENT NOT NULL,
	`transferId` int NOT NULL,
	`productId` int NOT NULL,
	`unitId` int NOT NULL,
	`unitName` varchar(100),
	`unitConversionRatio` decimal(15,6) NOT NULL DEFAULT '1',
	`quantity` decimal(15,4) NOT NULL,
	`baseQuantity` decimal(15,4) NOT NULL,
	`costSnapshot` decimal(15,4) DEFAULT '0',
	`totalCost` decimal(15,4) DEFAULT '0',
	`notes` text,
	`sortOrder` int DEFAULT 0,
	CONSTRAINT `warehouse_transfer_lines_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `warehouse_transfers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`transferNumber` varchar(30) NOT NULL,
	`fromWarehouseId` int NOT NULL,
	`toWarehouseId` int NOT NULL,
	`transferDate` bigint NOT NULL,
	`reference` varchar(100),
	`notes` text,
	`status` enum('draft','posted','reversed') NOT NULL DEFAULT 'draft',
	`isReversed` boolean NOT NULL DEFAULT false,
	`reversalOf` int,
	`reversedBy` int,
	`reversedAt` bigint,
	`postedBy` int,
	`postedAt` bigint,
	`createdBy` int,
	`createdAt` bigint,
	`updatedAt` bigint,
	CONSTRAINT `warehouse_transfers_id` PRIMARY KEY(`id`),
	CONSTRAINT `warehouse_transfers_transferNumber_unique` UNIQUE(`transferNumber`)
);
