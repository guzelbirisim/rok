ALTER TABLE `tournaments` ADD `community_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `daily_channel_cards_guild` ON `daily_channel_cards` (`day`,`guild_id`);