CREATE TABLE `lead_wait_dismissals` (
	`client_id` integer NOT NULL,
	`phone` text NOT NULL,
	`up_to_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`client_id`, `phone`, `up_to_at`),
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `clients` ADD `alert_minutes` integer DEFAULT 30 NOT NULL;