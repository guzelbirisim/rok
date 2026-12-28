CREATE TABLE `daily_practice` (
	`user_id` text NOT NULL,
	`day` integer NOT NULL,
	`position_id` text NOT NULL,
	`initial_fen` text NOT NULL,
	`color` text NOT NULL,
	`level` integer NOT NULL,
	`moves` text NOT NULL,
	`move_times` text NOT NULL,
	`status` text NOT NULL,
	`ending` text,
	`termination` text,
	`player_moves` integer NOT NULL,
	`time_ms` integer NOT NULL,
	`turn_started_at` integer NOT NULL,
	`game_id` text,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`quality` text,
	`accuracy` integer,
	`stars` integer,
	`bot_health` text,
	PRIMARY KEY(`user_id`, `day`, `started_at`)
);
--> statement-breakpoint
ALTER TABLE `daily_attempts` ADD `accuracy` integer;--> statement-breakpoint
ALTER TABLE `daily_attempts` ADD `stars` integer;--> statement-breakpoint
ALTER TABLE `daily_attempts` ADD `bot_health` text;--> statement-breakpoint
-- Quests from before accuracy counted keep the stars their move count (and safety net) earned them.
UPDATE `daily_attempts` SET `stars` = CASE
	WHEN `status` != 'won' THEN 0
	WHEN `player_moves` <= 25 AND NOT `safety_net_used` THEN 3
	WHEN `player_moves` <= 40 THEN 2
	WHEN `player_moves` <= 60 THEN 1
	ELSE 0
END WHERE `status` != 'playing';
