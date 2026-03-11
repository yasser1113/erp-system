ALTER TABLE `purchase_expense_lines` ADD `capitalize` boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `purchase_expense_lines` ADD `account_id` int;--> statement-breakpoint
ALTER TABLE `purchase_invoice_lines` ADD `allocated_expense_per_unit` decimal(15,6) DEFAULT '0';--> statement-breakpoint
ALTER TABLE `purchase_invoice_lines` ADD `manual_allocated_amount` decimal(15,4);