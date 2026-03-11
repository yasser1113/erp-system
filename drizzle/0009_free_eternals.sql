ALTER TABLE `customers` ADD `customer_type` enum('retail','wholesale') DEFAULT 'retail' NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `vat_type` enum('STANDARD_15','ZERO_RATED','EXEMPT','OUT_OF_SCOPE') DEFAULT 'STANDARD_15';--> statement-breakpoint
ALTER TABLE `products` ADD `allow_below_cost` boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE `products` ADD `max_discount_percent` decimal(5,2) DEFAULT '100';--> statement-breakpoint
ALTER TABLE `products` ADD `inventory_account_id` int;--> statement-breakpoint
ALTER TABLE `products` ADD `cogs_account_id` int;--> statement-breakpoint
ALTER TABLE `products` ADD `revenue_account_id` int;--> statement-breakpoint
ALTER TABLE `products` ADD `allow_negative_stock_override` boolean;--> statement-breakpoint
ALTER TABLE `products` ADD `has_posted_transaction` boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE `products` ADD `last_purchase_price` decimal(15,4);--> statement-breakpoint
ALTER TABLE `products` ADD `last_sale_date` timestamp;--> statement-breakpoint
ALTER TABLE `products` ADD `last_purchase_date` timestamp;--> statement-breakpoint
ALTER TABLE `products` ADD `default_warehouse_id` int;