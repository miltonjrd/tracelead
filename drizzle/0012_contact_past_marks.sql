CREATE TABLE `contact_past_marks` (
	`contact_id` integer NOT NULL,
	`client_id` integer NOT NULL,
	`marked_at` integer NOT NULL,
	`ended_at` integer NOT NULL,
	FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `contact_past_marks_client_idx` ON `contact_past_marks` (`client_id`,`contact_id`);