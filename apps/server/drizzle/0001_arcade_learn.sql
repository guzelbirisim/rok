CREATE TABLE `coach_plans` (
	`user_id` text NOT NULL,
	`week` integer NOT NULL,
	`items` text NOT NULL,
	`done` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `week`)
);
--> statement-breakpoint
CREATE TABLE `coach_puzzles` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`game_id` text NOT NULL,
	`ply` integer NOT NULL,
	`fen` text NOT NULL,
	`moves` text NOT NULL,
	`theme` text NOT NULL,
	`opponent` text NOT NULL,
	`played_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `coach_puzzles_user` ON `coach_puzzles` (`user_id`,`played_at`);--> statement-breakpoint
CREATE TABLE `coach_reviews` (
	`game_id` text NOT NULL,
	`user_id` text NOT NULL,
	`color` text NOT NULL,
	`version` integer NOT NULL,
	`quality` real,
	`motifs` text NOT NULL,
	`phases` text NOT NULL,
	`ended_at` integer NOT NULL,
	`at` integer NOT NULL,
	PRIMARY KEY(`game_id`, `user_id`)
);
--> statement-breakpoint
CREATE INDEX `coach_reviews_user` ON `coach_reviews` (`user_id`,`ended_at`);--> statement-breakpoint
CREATE TABLE `tablebase_cache` (
	`epd` text PRIMARY KEY NOT NULL,
	`json` text NOT NULL,
	`fetched_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `learn_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`item` text NOT NULL,
	`exercise` text,
	`outcome` text NOT NULL,
	`stars` integer,
	`score` integer,
	`total` integer,
	`ms` integer,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `learn_attempts_user_at` ON `learn_attempts` (`user_id`,`at`);--> statement-breakpoint
CREATE TABLE `learn_profiles` (
	`user_id` text PRIMARY KEY NOT NULL,
	`puzzle_level` integer DEFAULT 600 NOT NULL,
	`puzzles_played` integer DEFAULT 0 NOT NULL,
	`puzzle_streak` integer DEFAULT 0 NOT NULL,
	`best_puzzle_streak` integer DEFAULT 0 NOT NULL,
	`practice_streak` integer DEFAULT 0 NOT NULL,
	`last_plan_week` integer,
	`placement_passed` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `learn_progress` (
	`user_id` text NOT NULL,
	`item` text NOT NULL,
	`stars` integer DEFAULT 0 NOT NULL,
	`level` integer,
	`score` integer,
	`data` text,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `item`)
);
--> statement-breakpoint
CREATE TABLE `opening_quiz` (
	`user_id` text NOT NULL,
	`course` text NOT NULL,
	`ply` integer NOT NULL,
	`first_day` integer,
	`learned` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `course`, `ply`)
);
--> statement-breakpoint
CREATE TABLE `repertoire_cards` (
	`user_id` text NOT NULL,
	`color` text NOT NULL,
	`epd` text NOT NULL,
	`moves` text NOT NULL,
	`box` integer DEFAULT 1 NOT NULL,
	`due_day` integer NOT NULL,
	`last_answer` text,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `color`, `epd`)
);
--> statement-breakpoint
CREATE INDEX `repertoire_cards_due` ON `repertoire_cards` (`user_id`,`due_day`);--> statement-breakpoint
CREATE TABLE `repertoire_lines` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`color` text NOT NULL,
	`name` text NOT NULL,
	`moves` text NOT NULL,
	`source` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `repertoire_lines_user` ON `repertoire_lines` (`user_id`);--> statement-breakpoint
CREATE TABLE `repertoire_notices` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`game_id` text NOT NULL,
	`ply` integer NOT NULL,
	`kind` text NOT NULL,
	`suggested_move` text,
	`dismissed` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `repertoire_notices_user` ON `repertoire_notices` (`user_id`,`game_id`);--> statement-breakpoint
CREATE TABLE `puzzle_seen` (
	`user_id` text NOT NULL,
	`puzzle_id` text NOT NULL,
	`outcome` text NOT NULL,
	`at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `puzzle_id`)
);
--> statement-breakpoint
CREATE INDEX `puzzle_seen_user_at` ON `puzzle_seen` (`user_id`,`at`);--> statement-breakpoint
ALTER TABLE `daily_attempts` ADD `quality` text;--> statement-breakpoint
ALTER TABLE `daily_attempts` ADD `bot_cp` integer;