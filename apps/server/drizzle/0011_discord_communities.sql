CREATE TABLE `discord_communities` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text DEFAULT 'unknown' NOT NULL,
	`name` text,
	`name_source` text DEFAULT 'none' NOT NULL,
	`icon` text,
	`member_count` integer,
	`presence_count` integer,
	`locale` text,
	`first_seen_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`checked_at` integer,
	`refreshed_at` integer
);
