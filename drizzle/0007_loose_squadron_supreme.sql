CREATE TABLE `pos_cash_movements` (
	`id` int AUTO_INCREMENT NOT NULL,
	`shiftId` int NOT NULL,
	`terminalId` int NOT NULL,
	`type` varchar(30) NOT NULL,
	`amount` decimal(15,4) NOT NULL,
	`reason` varchar(500) NOT NULL,
	`performedBy` int NOT NULL,
	`managerApproved` tinyint DEFAULT 0,
	`managerPin` varchar(10),
	`journalEntryId` int,
	`createdAt` bigint,
	CONSTRAINT `pos_cash_movements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `pos_shifts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`terminalId` int NOT NULL,
	`cashierId` int NOT NULL,
	`branchId` int,
	`warehouseId` int,
	`status` varchar(20) NOT NULL DEFAULT 'open',
	`openTime` bigint NOT NULL,
	`closeTime` bigint,
	`openingFloat` decimal(15,4) NOT NULL DEFAULT '0',
	`cashSales` decimal(15,4) DEFAULT '0',
	`cardSales` decimal(15,4) DEFAULT '0',
	`transferSales` decimal(15,4) DEFAULT '0',
	`cashIn` decimal(15,4) DEFAULT '0',
	`cashOut` decimal(15,4) DEFAULT '0',
	`safeDropTotal` decimal(15,4) DEFAULT '0',
	`cashRefunds` decimal(15,4) DEFAULT '0',
	`totalSales` decimal(15,4) DEFAULT '0',
	`totalReturns` decimal(15,4) DEFAULT '0',
	`receiptCount` int DEFAULT 0,
	`returnCount` int DEFAULT 0,
	`expectedCash` decimal(15,4) DEFAULT '0',
	`countedCash` decimal(15,4),
	`variance` decimal(15,4),
	`journalEntryId` int,
	`closedBy` int,
	`notes` text,
	`createdAt` bigint,
	CONSTRAINT `pos_shifts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `pos_terminals` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`branchId` int,
	`warehouseId` int NOT NULL,
	`isActive` tinyint NOT NULL DEFAULT 1,
	`notes` text,
	`createdAt` bigint,
	CONSTRAINT `pos_terminals_id` PRIMARY KEY(`id`)
);
