CREATE TABLE `daily_reminders` (
	`user_id` text PRIMARY KEY NOT NULL,
	`locale` text NOT NULL,
	`reminded_day` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
