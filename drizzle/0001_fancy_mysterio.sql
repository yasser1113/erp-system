CREATE TABLE `accounts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(20) NOT NULL,
	`nameAr` varchar(300) NOT NULL,
	`nameEn` varchar(300),
	`type` enum('asset','liability','equity','revenue','expense') NOT NULL,
	`subType` varchar(50),
	`parentId` int,
	`level` int NOT NULL DEFAULT 1,
	`isHeader` boolean NOT NULL DEFAULT false,
	`balance` decimal(15,4) NOT NULL DEFAULT '0',
	`normalBalance` enum('debit','credit') NOT NULL,
	`isActive` boolean NOT NULL DEFAULT true,
	`isSystem` boolean NOT NULL DEFAULT false,
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `accounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `accounts_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `approval_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`type` enum('discount','below_cost','credit_override','disposal','return_no_invoice','price_override') NOT NULL,
	`referenceType` varchar(50),
	`referenceId` int,
	`requestedBy` int NOT NULL,
	`requestedValue` decimal(15,4),
	`notes` text,
	`status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
	`reviewedBy` int,
	`reviewNotes` text,
	`reviewedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `approval_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int,
	`userName` varchar(200),
	`action` varchar(100) NOT NULL,
	`tableName` varchar(100) NOT NULL,
	`recordId` int,
	`oldValues` json,
	`newValues` json,
	`ipAddress` varchar(50),
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `audit_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(20) NOT NULL,
	`nameAr` varchar(200) NOT NULL,
	`nameEn` varchar(200),
	`parentId` int,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `categories_id` PRIMARY KEY(`id`),
	CONSTRAINT `categories_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `customers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(20) NOT NULL,
	`nameAr` varchar(300) NOT NULL,
	`nameEn` varchar(300),
	`phone` varchar(20),
	`phone2` varchar(20),
	`email` varchar(320),
	`address` text,
	`taxNumber` varchar(50),
	`creditLimit` decimal(15,4) DEFAULT '0',
	`paymentTerms` int DEFAULT 0,
	`balance` decimal(15,4) NOT NULL DEFAULT '0',
	`salesRepId` int,
	`priceListId` int,
	`isActive` boolean NOT NULL DEFAULT true,
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `customers_id` PRIMARY KEY(`id`),
	CONSTRAINT `customers_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`expenseNumber` varchar(50) NOT NULL,
	`accountId` int NOT NULL,
	`amount` decimal(15,4) NOT NULL,
	`description` text NOT NULL,
	`expenseDate` timestamp NOT NULL DEFAULT (now()),
	`paymentMethod` enum('cash','bank','card') DEFAULT 'cash',
	`status` enum('draft','posted') NOT NULL DEFAULT 'draft',
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `expenses_id` PRIMARY KEY(`id`),
	CONSTRAINT `expenses_expenseNumber_unique` UNIQUE(`expenseNumber`)
);
--> statement-breakpoint
CREATE TABLE `inventory` (
	`id` int AUTO_INCREMENT NOT NULL,
	`productId` int NOT NULL,
	`warehouseId` int NOT NULL,
	`quantity` decimal(15,4) NOT NULL DEFAULT '0',
	`avgCost` decimal(15,4) NOT NULL DEFAULT '0',
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `inventory_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `inventory_movements` (
	`id` int AUTO_INCREMENT NOT NULL,
	`productId` int NOT NULL,
	`warehouseId` int NOT NULL,
	`type` enum('in','out','transfer','adjustment','return','disposal') NOT NULL,
	`quantity` decimal(15,4) NOT NULL,
	`unitCost` decimal(15,4) DEFAULT '0',
	`totalCost` decimal(15,4) DEFAULT '0',
	`referenceType` varchar(50),
	`referenceId` int,
	`notes` text,
	`createdBy` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `inventory_movements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `journal_entries` (
	`id` int AUTO_INCREMENT NOT NULL,
	`entryNumber` varchar(50) NOT NULL,
	`entryDate` timestamp NOT NULL DEFAULT (now()),
	`description` text NOT NULL,
	`referenceType` varchar(50),
	`referenceId` int,
	`totalDebit` decimal(15,4) NOT NULL DEFAULT '0',
	`totalCredit` decimal(15,4) NOT NULL DEFAULT '0',
	`status` enum('draft','posted','reversed') NOT NULL DEFAULT 'draft',
	`isAutomatic` boolean NOT NULL DEFAULT false,
	`createdBy` int,
	`postedBy` int,
	`postedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `journal_entries_id` PRIMARY KEY(`id`),
	CONSTRAINT `journal_entries_entryNumber_unique` UNIQUE(`entryNumber`)
);
--> statement-breakpoint
CREATE TABLE `journal_entry_lines` (
	`id` int AUTO_INCREMENT NOT NULL,
	`entryId` int NOT NULL,
	`accountId` int NOT NULL,
	`description` text,
	`debit` decimal(15,4) NOT NULL DEFAULT '0',
	`credit` decimal(15,4) NOT NULL DEFAULT '0',
	`partyType` enum('customer','supplier'),
	`partyId` int,
	`sortOrder` int DEFAULT 0,
	CONSTRAINT `journal_entry_lines_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`type` varchar(50) NOT NULL,
	`title` varchar(300) NOT NULL,
	`message` text,
	`isRead` boolean NOT NULL DEFAULT false,
	`userId` int,
	`referenceType` varchar(50),
	`referenceId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `notifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `payment_allocations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`paymentId` int NOT NULL,
	`invoiceType` enum('sales','purchase') NOT NULL,
	`invoiceId` int NOT NULL,
	`allocatedAmount` decimal(15,4) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `payment_allocations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`paymentNumber` varchar(50) NOT NULL,
	`type` enum('customer_receipt','supplier_payment','expense') NOT NULL,
	`partyType` enum('customer','supplier'),
	`partyId` int,
	`amount` decimal(15,4) NOT NULL,
	`paymentMethod` enum('cash','bank','card','cheque','transfer') NOT NULL,
	`paymentDate` timestamp NOT NULL DEFAULT (now()),
	`referenceNumber` varchar(100),
	`bankName` varchar(200),
	`chequeNumber` varchar(50),
	`chequeDate` date,
	`notes` text,
	`status` enum('pending','posted','cancelled') NOT NULL DEFAULT 'pending',
	`accountId` int,
	`createdBy` int,
	`postedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `payments_id` PRIMARY KEY(`id`),
	CONSTRAINT `payments_paymentNumber_unique` UNIQUE(`paymentNumber`)
);
--> statement-breakpoint
CREATE TABLE `price_lists` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(20) NOT NULL,
	`nameAr` varchar(200) NOT NULL,
	`nameEn` varchar(200),
	`discountPercent` decimal(5,2) DEFAULT '0',
	`isDefault` boolean NOT NULL DEFAULT false,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `price_lists_id` PRIMARY KEY(`id`),
	CONSTRAINT `price_lists_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(50) NOT NULL,
	`barcode` varchar(100),
	`nameAr` varchar(300) NOT NULL,
	`nameEn` varchar(300),
	`categoryId` int,
	`unitId` int,
	`costPrice` decimal(15,4) NOT NULL DEFAULT '0',
	`retailPrice` decimal(15,4) NOT NULL DEFAULT '0',
	`wholesalePrice` decimal(15,4) DEFAULT '0',
	`minPrice` decimal(15,4) DEFAULT '0',
	`taxRate` decimal(5,2) DEFAULT '15.00',
	`minStock` decimal(15,4) DEFAULT '0',
	`maxStock` decimal(15,4),
	`description` text,
	`isActive` boolean NOT NULL DEFAULT true,
	`trackInventory` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `products_id` PRIMARY KEY(`id`),
	CONSTRAINT `products_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `purchase_invoice_lines` (
	`id` int AUTO_INCREMENT NOT NULL,
	`invoiceId` int NOT NULL,
	`productId` int NOT NULL,
	`quantity` decimal(15,4) NOT NULL,
	`unitCost` decimal(15,4) NOT NULL,
	`taxRate` decimal(5,2) DEFAULT '15.00',
	`taxAmount` decimal(15,4) DEFAULT '0',
	`lineTotal` decimal(15,4) NOT NULL,
	`notes` text,
	CONSTRAINT `purchase_invoice_lines_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `purchase_invoices` (
	`id` int AUTO_INCREMENT NOT NULL,
	`invoiceNumber` varchar(50) NOT NULL,
	`type` enum('purchase','return') NOT NULL DEFAULT 'purchase',
	`supplierId` int NOT NULL,
	`warehouseId` int NOT NULL,
	`invoiceDate` timestamp NOT NULL DEFAULT (now()),
	`dueDate` timestamp,
	`subtotal` decimal(15,4) NOT NULL DEFAULT '0',
	`discountAmount` decimal(15,4) NOT NULL DEFAULT '0',
	`taxAmount` decimal(15,4) NOT NULL DEFAULT '0',
	`totalAmount` decimal(15,4) NOT NULL DEFAULT '0',
	`paidAmount` decimal(15,4) NOT NULL DEFAULT '0',
	`remainingAmount` decimal(15,4) NOT NULL DEFAULT '0',
	`status` enum('draft','posted','paid','partial','cancelled') NOT NULL DEFAULT 'draft',
	`notes` text,
	`createdBy` int,
	`postedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `purchase_invoices_id` PRIMARY KEY(`id`),
	CONSTRAINT `purchase_invoices_invoiceNumber_unique` UNIQUE(`invoiceNumber`)
);
--> statement-breakpoint
CREATE TABLE `sales_invoice_lines` (
	`id` int AUTO_INCREMENT NOT NULL,
	`invoiceId` int NOT NULL,
	`productId` int NOT NULL,
	`quantity` decimal(15,4) NOT NULL,
	`unitPrice` decimal(15,4) NOT NULL,
	`costPrice` decimal(15,4) DEFAULT '0',
	`discountPercent` decimal(5,2) DEFAULT '0',
	`discountAmount` decimal(15,4) DEFAULT '0',
	`taxRate` decimal(5,2) DEFAULT '15.00',
	`taxAmount` decimal(15,4) DEFAULT '0',
	`lineTotal` decimal(15,4) NOT NULL,
	`notes` text,
	CONSTRAINT `sales_invoice_lines_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sales_invoices` (
	`id` int AUTO_INCREMENT NOT NULL,
	`invoiceNumber` varchar(50) NOT NULL,
	`type` enum('sale','return') NOT NULL DEFAULT 'sale',
	`customerId` int,
	`warehouseId` int NOT NULL,
	`salesRepId` int,
	`invoiceDate` timestamp NOT NULL DEFAULT (now()),
	`dueDate` timestamp,
	`subtotal` decimal(15,4) NOT NULL DEFAULT '0',
	`discountAmount` decimal(15,4) NOT NULL DEFAULT '0',
	`discountPercent` decimal(5,2) DEFAULT '0',
	`taxAmount` decimal(15,4) NOT NULL DEFAULT '0',
	`totalAmount` decimal(15,4) NOT NULL DEFAULT '0',
	`paidAmount` decimal(15,4) NOT NULL DEFAULT '0',
	`remainingAmount` decimal(15,4) NOT NULL DEFAULT '0',
	`status` enum('draft','posted','paid','partial','cancelled') NOT NULL DEFAULT 'draft',
	`paymentMethod` enum('cash','credit','card','bank','cheque','mixed') DEFAULT 'cash',
	`notes` text,
	`originalInvoiceId` int,
	`returnReason` text,
	`createdBy` int,
	`postedBy` int,
	`postedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `sales_invoices_id` PRIMARY KEY(`id`),
	CONSTRAINT `sales_invoices_invoiceNumber_unique` UNIQUE(`invoiceNumber`)
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`key` varchar(100) NOT NULL,
	`value` text,
	`label` varchar(200),
	`category` varchar(50),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `settings_key_unique` UNIQUE(`key`)
);
--> statement-breakpoint
CREATE TABLE `suppliers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(20) NOT NULL,
	`nameAr` varchar(300) NOT NULL,
	`nameEn` varchar(300),
	`phone` varchar(20),
	`email` varchar(320),
	`address` text,
	`taxNumber` varchar(50),
	`balance` decimal(15,4) NOT NULL DEFAULT '0',
	`paymentTerms` int DEFAULT 0,
	`isActive` boolean NOT NULL DEFAULT true,
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `suppliers_id` PRIMARY KEY(`id`),
	CONSTRAINT `suppliers_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `units` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(20) NOT NULL,
	`nameAr` varchar(100) NOT NULL,
	`nameEn` varchar(100),
	`isActive` boolean NOT NULL DEFAULT true,
	CONSTRAINT `units_id` PRIMARY KEY(`id`),
	CONSTRAINT `units_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `warehouses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`code` varchar(20) NOT NULL,
	`nameAr` varchar(200) NOT NULL,
	`nameEn` varchar(200),
	`address` text,
	`isDefault` boolean NOT NULL DEFAULT false,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `warehouses_id` PRIMARY KEY(`id`),
	CONSTRAINT `warehouses_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
ALTER TABLE `users` MODIFY COLUMN `role` enum('admin','accountant','sales','warehouse','user') NOT NULL DEFAULT 'user';--> statement-breakpoint
ALTER TABLE `users` ADD `isActive` boolean DEFAULT true NOT NULL;