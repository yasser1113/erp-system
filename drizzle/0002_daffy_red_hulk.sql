CREATE TABLE `aging_bucket_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sortOrder` int NOT NULL DEFAULT 0,
	`label` varchar(100) NOT NULL,
	`fromDays` int NOT NULL DEFAULT 0,
	`toDays` int,
	`isOpenEnded` boolean NOT NULL DEFAULT false,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` bigint,
	`updatedAt` bigint,
	CONSTRAINT `aging_bucket_settings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `bundle_components` (
	`id` int AUTO_INCREMENT NOT NULL,
	`bundle_item_id` int NOT NULL,
	`component_item_id` int NOT NULL,
	`qty_in_base_unit` decimal(15,4) NOT NULL,
	`sort_order` int DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `bundle_components_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `product_units` (
	`id` int AUTO_INCREMENT NOT NULL,
	`product_id` int NOT NULL,
	`unit_name` varchar(100) NOT NULL,
	`conversion_ratio` int NOT NULL DEFAULT 1,
	`barcode` varchar(100),
	`is_base_unit` boolean NOT NULL DEFAULT false,
	`is_default_sales` boolean NOT NULL DEFAULT false,
	`is_default_purchase` boolean NOT NULL DEFAULT false,
	`is_active` boolean NOT NULL DEFAULT true,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `product_units_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `inventory_movements` MODIFY COLUMN `type` enum('in','out','transfer','adjustment','return','disposal','opening','bundle_out','bundle_return') NOT NULL;--> statement-breakpoint
ALTER TABLE `purchase_invoices` MODIFY COLUMN `status` enum('draft','posted','paid','partial','cancelled','reversed') NOT NULL DEFAULT 'draft';--> statement-breakpoint
ALTER TABLE `sales_invoices` MODIFY COLUMN `status` enum('draft','posted','paid','partial','cancelled','reversed') NOT NULL DEFAULT 'draft';--> statement-breakpoint
ALTER TABLE `customers` ADD `blockCustomer` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `customers` ADD `allowCreditSales` boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `customers` ADD `creditDays` int DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE `customers` ADD `showLastPrice` boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `customers` ADD `creditBalance` decimal(15,4) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE `customers` ADD `departmentId` int;--> statement-breakpoint
ALTER TABLE `payment_allocations` ADD `allocationMode` enum('auto','manual') DEFAULT 'auto' NOT NULL;--> statement-breakpoint
ALTER TABLE `payment_allocations` ADD `allocatedBy` int;--> statement-breakpoint
ALTER TABLE `payment_allocations` ADD `allocatedAt` timestamp DEFAULT (now()) NOT NULL;--> statement-breakpoint
ALTER TABLE `payments` ADD `creditBalance` decimal(15,4) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE `payments` ADD `multiPayments` json;--> statement-breakpoint
ALTER TABLE `products` ADD `sku` varchar(100) NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `item_type` enum('stock','service','bundle') DEFAULT 'stock' NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `pricing_mode` enum('fixed','manual') DEFAULT 'fixed';--> statement-breakpoint
ALTER TABLE `products` ADD `base_unit_name` varchar(50) DEFAULT 'قطعة' NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `default_supplier_id` int;--> statement-breakpoint
ALTER TABLE `sales_invoice_lines` ADD `is_bundle_line` boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE `sales_invoice_lines` ADD `bundle_cost_snapshot` decimal(15,4) DEFAULT '0';--> statement-breakpoint
ALTER TABLE `sales_invoice_lines` ADD `unit_id` int;--> statement-breakpoint
ALTER TABLE `sales_invoice_lines` ADD `unit_name` varchar(100);--> statement-breakpoint
ALTER TABLE `sales_invoice_lines` ADD `unit_conversion_ratio` int DEFAULT 1;--> statement-breakpoint
ALTER TABLE `sales_invoices` ADD `invoice_category` enum('B2B','B2C') DEFAULT 'B2C';