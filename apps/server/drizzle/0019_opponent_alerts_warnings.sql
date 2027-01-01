CREATE TABLE `opponent_alerts` (
	`user_id` text PRIMARY KEY NOT NULL,
	`locale` text NOT NULL,
	`day` integer DEFAULT 0 NOT NULL,
	`sent` integer DEFAULT 0 NOT NULL,
	`last_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `player_warnings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`reason` text NOT NULL,
	`by_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`seen_at` integer
);
--> statement-breakpoint
CREATE INDEX `player_warnings_user` ON `player_warnings` (`user_id`,`seen_at`);--> statement-breakpoint
CREATE TABLE `arena_channels` (
	`guild_id` text PRIMARY KEY NOT NULL,
	`channel_id` text NOT NULL,
	`locale` text NOT NULL,
	`created_at` integer NOT NULL,
	`posted_id` text
);
