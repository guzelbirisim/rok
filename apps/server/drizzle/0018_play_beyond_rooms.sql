CREATE TABLE `matchmaking_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` integer NOT NULL,
	`kind` text NOT NULL,
	`outcome` text NOT NULL,
	`wait_ms` integer
);
--> statement-breakpoint
CREATE INDEX `matchmaking_log_at` ON `matchmaking_log` (`at`);--> statement-breakpoint
CREATE TABLE `feature_switches` (
	`id` text PRIMARY KEY NOT NULL,
	`on` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `player_blocks` (
	`user_id` text NOT NULL,
	`blocked_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `blocked_id`)
);
--> statement-breakpoint
CREATE INDEX `player_blocks_blocked` ON `player_blocks` (`blocked_id`);--> statement-breakpoint
CREATE TABLE `player_reports` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`reporter_id` text NOT NULL,
	`reported_id` text NOT NULL,
	`game_id` text,
	`reason` text NOT NULL,
	`created_at` integer NOT NULL,
	`closed_at` integer
);
--> statement-breakpoint
CREATE INDEX `player_reports_reported` ON `player_reports` (`reported_id`,`closed_at`);--> statement-breakpoint
CREATE TABLE `player_suspensions` (
	`user_id` text PRIMARY KEY NOT NULL,
	`until` integer,
	`reason` text NOT NULL,
	`by_id` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `arena_reminders` (
	`user_id` text PRIMARY KEY NOT NULL,
	`locale` text NOT NULL,
	`reminded_id` text
);
--> statement-breakpoint
CREATE TABLE `player_prefs` (
	`user_id` text PRIMARY KEY NOT NULL,
	`start_level` text,
	`hide_from_board` integer DEFAULT false NOT NULL,
	`hide_online` integer DEFAULT false NOT NULL,
	`no_invites` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE `player_ratings` ADD `opponents` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `rating_changes` ADD `weight` real DEFAULT 1 NOT NULL;--> statement-breakpoint
-- Players from before opponents were counted keep their places.
UPDATE `player_ratings` SET `opponents` = (
	SELECT count(DISTINCT `theirs`.`user_id`) FROM `rating_changes` AS `mine`
	JOIN `rating_changes` AS `theirs` ON `theirs`.`game_id` = `mine`.`game_id` AND `theirs`.`server_id` = `mine`.`server_id` AND `theirs`.`user_id` <> `mine`.`user_id`
	WHERE `mine`.`user_id` = `player_ratings`.`user_id` AND `mine`.`server_id` = `player_ratings`.`server_id` AND `mine`.`pool` = `player_ratings`.`pool`
);
