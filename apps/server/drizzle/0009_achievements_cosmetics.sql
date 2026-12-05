CREATE TABLE `achievement_stats` (
	`user_id` text PRIMARY KEY NOT NULL,
	`games` integer NOT NULL,
	`wins` integer NOT NULL,
	`win_modes` text NOT NULL,
	`team_games` integer NOT NULL,
	`chaos_survived` integer NOT NULL,
	`discord_games` integer NOT NULL,
	`simuls_hosted` integer NOT NULL,
	`tournament_wins` integer NOT NULL,
	`backfilled_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `user_achievements` (
	`user_id` text NOT NULL,
	`achievement_id` text NOT NULL,
	`unlocked_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `achievement_id`)
);
--> statement-breakpoint
CREATE TABLE `user_cosmetics` (
	`user_id` text PRIMARY KEY NOT NULL,
	`pieces` text NOT NULL,
	`board` text NOT NULL,
	`updated_at` integer NOT NULL
);
