CREATE TABLE `chesscom_imports` (
	`user_id` text NOT NULL,
	`url` text NOT NULL,
	`game_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `url`)
);
--> statement-breakpoint
CREATE TABLE `chesscom_links` (
	`user_id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`username_key` text NOT NULL,
	`linked_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chesscom_links_username` ON `chesscom_links` (`username_key`);--> statement-breakpoint
CREATE TABLE `daily_attempts` (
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
	`losing_turns` integer NOT NULL,
	`game_id` text,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	PRIMARY KEY(`user_id`, `day`)
);
--> statement-breakpoint
CREATE INDEX `daily_attempts_day` ON `daily_attempts` (`day`,`status`);--> statement-breakpoint
CREATE INDEX `daily_attempts_user_status` ON `daily_attempts` (`user_id`,`status`);--> statement-breakpoint
CREATE TABLE `daily_guild_members` (
	`guild_id` text NOT NULL,
	`user_id` text NOT NULL,
	`seen_at` integer NOT NULL,
	PRIMARY KEY(`guild_id`, `user_id`)
);
--> statement-breakpoint
CREATE TABLE `game_participants` (
	`game_id` text NOT NULL,
	`user_id` text NOT NULL,
	`ended_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `game_participants_user` ON `game_participants` (`user_id`,`ended_at`,`game_id`);--> statement-breakpoint
CREATE TABLE `games` (
	`id` text PRIMARY KEY NOT NULL,
	`mode` text NOT NULL,
	`origin` text NOT NULL,
	`white` text NOT NULL,
	`black` text NOT NULL,
	`time_control` text,
	`initial_fen` text NOT NULL,
	`moves` text NOT NULL,
	`move_times` text,
	`result` text,
	`termination` text NOT NULL,
	`source` text,
	`session_id` text,
	`session_board` integer DEFAULT 0 NOT NULL,
	`guild_id` text,
	`owner_id` text,
	`client_id` text,
	`created_at` integer NOT NULL,
	`ended_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `games_ended_at` ON `games` (`ended_at`);--> statement-breakpoint
CREATE INDEX `games_owner` ON `games` (`owner_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `games_session_board` ON `games` (`session_id`,`session_board`) WHERE session_id is not null;--> statement-breakpoint
CREATE UNIQUE INDEX `games_owner_client` ON `games` (`owner_id`,`client_id`) WHERE client_id is not null;--> statement-breakpoint
CREATE TABLE `tournament_pairings` (
	`id` text PRIMARY KEY NOT NULL,
	`tournament_id` text NOT NULL,
	`round` integer NOT NULL,
	`white_id` text NOT NULL,
	`black_id` text,
	`session_id` text,
	`result` text,
	`forfeit` integer NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer
);
--> statement-breakpoint
CREATE INDEX `tournament_pairings_tournament` ON `tournament_pairings` (`tournament_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `tournament_pairings_session` ON `tournament_pairings` (`session_id`);--> statement-breakpoint
CREATE TABLE `tournament_players` (
	`tournament_id` text NOT NULL,
	`user_id` text NOT NULL,
	`user` text NOT NULL,
	`seed` integer NOT NULL,
	`paused` integer NOT NULL,
	`withdrawn` integer NOT NULL,
	`joined_at` integer NOT NULL,
	PRIMARY KEY(`tournament_id`, `user_id`)
);
--> statement-breakpoint
CREATE INDEX `tournament_players_user` ON `tournament_players` (`user_id`,`tournament_id`);--> statement-breakpoint
CREATE TABLE `tournaments` (
	`id` text PRIMARY KEY NOT NULL,
	`format` text NOT NULL,
	`name` text NOT NULL,
	`room_id` text NOT NULL,
	`guild_id` text,
	`host` text NOT NULL,
	`time_control` text NOT NULL,
	`duration_minutes` integer,
	`status` text NOT NULL,
	`starts_at` integer,
	`started_at` integer,
	`ends_at` integer,
	`ended_at` integer,
	`round` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `tournaments_room` ON `tournaments` (`room_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `tournaments_status` ON `tournaments` (`status`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`display_name` text NOT NULL,
	`avatar_url` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `game_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`mode` text NOT NULL,
	`status` text NOT NULL,
	`room_id` text,
	`guild_id` text,
	`host_id` text,
	`origin` text NOT NULL,
	`config` text NOT NULL,
	`seats` text NOT NULL,
	`state` text NOT NULL,
	`clocks` text,
	`rev` integer NOT NULL,
	`abandoned` text NOT NULL,
	`result` text,
	`rematch` text NOT NULL,
	`game_ids` text NOT NULL,
	`created_at` integer NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `game_sessions_status` ON `game_sessions` (`status`);--> statement-breakpoint
CREATE INDEX `game_sessions_room` ON `game_sessions` (`room_id`,`status`);