CREATE TABLE `daily_cards` (
	`community_id` text NOT NULL,
	`message_id` text NOT NULL,
	`day` integer NOT NULL,
	`token` text,
	`expires_at` integer NOT NULL,
	`lead_user_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`community_id`, `message_id`)
);
--> statement-breakpoint
CREATE INDEX `daily_cards_day` ON `daily_cards` (`community_id`,`day`);--> statement-breakpoint
CREATE TABLE `daily_summaries` (
	`community_id` text NOT NULL,
	`day` integer NOT NULL,
	`message_id` text,
	`posted_at` integer NOT NULL,
	PRIMARY KEY(`community_id`, `day`)
);
