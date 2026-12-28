CREATE TABLE `player_ratings` (
	`user_id` text NOT NULL,
	`server_id` text NOT NULL,
	`pool` text NOT NULL,
	`rating` real NOT NULL,
	`sd` real NOT NULL,
	`wins` integer NOT NULL,
	`draws` integer NOT NULL,
	`losses` integer NOT NULL,
	`peak` real,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `server_id`, `pool`)
);
--> statement-breakpoint
CREATE INDEX `player_ratings_board` ON `player_ratings` (`server_id`,`pool`,`rating`);--> statement-breakpoint
CREATE TABLE `rating_changes` (
	`game_id` text NOT NULL,
	`user_id` text NOT NULL,
	`server_id` text NOT NULL,
	`pool` text NOT NULL,
	`rating_before` real NOT NULL,
	`sd_before` real NOT NULL,
	`rating_after` real NOT NULL,
	`sd_after` real NOT NULL,
	`at` integer NOT NULL,
	PRIMARY KEY(`game_id`, `user_id`, `server_id`)
);
--> statement-breakpoint
CREATE INDEX `rating_changes_user` ON `rating_changes` (`user_id`,`server_id`,`pool`,`at`);