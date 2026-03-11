CREATE TABLE `accounting_periods` (
	`id` int AUTO_INCREMENT NOT NULL,
	`periodName` varchar(100) NOT NULL,
	`fiscalYear` int NOT NULL,
	`periodMonth` int NOT NULL,
	`startDate` date NOT NULL,
	`endDate` date NOT NULL,
	`status` enum('open','closed','locked') NOT NULL DEFAULT 'open',
	`closedBy` int,
	`closedAt` timestamp,
	`yearEndTransferred` boolean NOT NULL DEFAULT false,
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `accounting_periods_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `cost_centers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(20) NOT NULL,
	`nameAr` varchar(200) NOT NULL,
	`nameEn` varchar(200),
	`parentId` int,
	`isActive` boolean NOT NULL DEFAULT true,
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `cost_centers_id` PRIMARY KEY(`id`),
	CONSTRAINT `cost_centers_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `purchase_expense_lines` (
	`id` int AUTO_INCREMENT NOT NULL,
	`invoice_id` int NOT NULL,
	`expense_type` varchar(100) NOT NULL,
	`description` text,
	`amount` decimal(15,4) NOT NULL,
	`vat_rate` decimal(5,2) DEFAULT '0',
	`vat_amount` decimal(15,4) DEFAULT '0',
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `purchase_expense_lines_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `journal_entry_lines` ADD `costCenterId` int;--> statement-breakpoint
ALTER TABLE `purchase_invoice_lines` ADD `discountPercent` decimal(5,2) DEFAULT '0';--> statement-breakpoint
ALTER TABLE `purchase_invoice_lines` ADD `discountAmount` decimal(15,4) DEFAULT '0';--> statement-breakpoint
ALTER TABLE `purchase_invoice_lines` ADD `unitId` int;--> statement-breakpoint
ALTER TABLE `purchase_invoice_lines` ADD `unitName` varchar(100);--> statement-breakpoint
ALTER TABLE `purchase_invoice_lines` ADD `unitConversionRatio` decimal(10,4) DEFAULT '1';--> statement-breakpoint
ALTER TABLE `purchase_invoice_lines` ADD `costSnapshot` decimal(15,4) DEFAULT '0';--> statement-breakpoint
ALTER TABLE `purchase_invoice_lines` ADD `allocated_expenses` decimal(15,4) DEFAULT '0';--> statement-breakpoint
ALTER TABLE `purchase_invoice_lines` ADD `vat_type` enum('STANDARD_15','ZERO_RATED','EXEMPT','OUT_OF_SCOPE') DEFAULT 'STANDARD_15';--> statement-breakpoint
ALTER TABLE `purchase_invoices` ADD `paymentMethod` enum('cash','credit','bank','cheque','transfer','mixed') DEFAULT 'cash';--> statement-breakpoint
ALTER TABLE `purchase_invoices` ADD `additionalExpenses` decimal(15,4) DEFAULT '0';--> statement-breakpoint
ALTER TABLE `purchase_invoices` ADD `additionalExpensesDesc` text;--> statement-breakpoint
ALTER TABLE `purchase_invoices` ADD `expense_allocation_method` enum('by_value','by_qty') DEFAULT 'by_value';--> statement-breakpoint
ALTER TABLE `purchase_invoices` ADD `originalInvoiceId` int;--> statement-breakpoint
ALTER TABLE `purchase_invoices` ADD `returnReason` text;--> statement-breakpoint
ALTER TABLE `purchase_invoices` ADD `discountPercent` decimal(5,2) DEFAULT '0';--> statement-breakpoint
ALTER TABLE `purchase_invoices` ADD `reversal_of` int;--> statement-breakpoint
ALTER TABLE `purchase_invoices` ADD `reversed_by` int;--> statement-breakpoint
ALTER TABLE `purchase_invoices` ADD `reversed_at` timestamp;--> statement-breakpoint
ALTER TABLE `purchase_invoices` ADD `is_reversed` boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE `purchase_invoices` ADD `supplier_invoice_number` varchar(100);--> statement-breakpoint
ALTER TABLE `purchase_invoices` ADD `postedBy` int;--> statement-breakpoint
ALTER TABLE `suppliers` ADD `creditDays` int DEFAULT 30;--> statement-breakpoint
ALTER TABLE `suppliers` ADD `creditLimit` decimal(15,4) DEFAULT '0';--> statement-breakpoint
ALTER TABLE `suppliers` ADD `creditBalance` decimal(15,4) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE `suppliers` ADD `allowCreditPurchases` boolean DEFAULT true;--> statement-breakpoint
ALTER TABLE `suppliers` ADD `blockSupplier` boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE `suppliers` ADD `glAccountId` int;