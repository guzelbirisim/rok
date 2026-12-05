CREATE TABLE `session_heartbeat` (
	`id` integer PRIMARY KEY NOT NULL,
	`at` integer NOT NULL,
	`frozen` text NOT NULL
);
