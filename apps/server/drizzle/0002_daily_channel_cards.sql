CREATE TABLE `daily_channel_cards` (
	`day` integer NOT NULL,
	`channel_id` text NOT NULL,
	`guild_id` text NOT NULL,
	`message_id` text,
	`summary_posted_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`day`, `channel_id`)
);
