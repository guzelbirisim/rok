CREATE TABLE `community_plays` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`community_id` text NOT NULL,
	`day` integer NOT NULL,
	`key` text NOT NULL,
	`at` integer NOT NULL,
	`play` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `community_plays_key` ON `community_plays` (`community_id`,`key`);--> statement-breakpoint
CREATE INDEX `community_plays_day` ON `community_plays` (`community_id`,`day`);--> statement-breakpoint
ALTER TABLE `daily_attempts` ADD `safety_net_used` integer DEFAULT false NOT NULL;