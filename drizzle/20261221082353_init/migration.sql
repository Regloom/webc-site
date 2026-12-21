CREATE TABLE `account` (
	`id` text PRIMARY KEY,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_account_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `bank_accounts` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`seller_profile_id` text NOT NULL,
	`label` text NOT NULL,
	`currency` text DEFAULT 'EUR' NOT NULL,
	`fields_json` text DEFAULT '[]' NOT NULL,
	`is_default` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_bank_accounts_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_bank_accounts_seller_profile_id_seller_profiles_id_fk` FOREIGN KEY (`seller_profile_id`) REFERENCES `seller_profiles`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `clients` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`tax_no` text DEFAULT '' NOT NULL,
	`default_currency` text DEFAULT 'EUR' NOT NULL,
	`default_rate_cents` integer DEFAULT 0 NOT NULL,
	`default_unit` text DEFAULT 'Hours' NOT NULL,
	`default_description` text DEFAULT '' NOT NULL,
	`default_seller_profile_id` text,
	`default_bank_account_id` text,
	`default_template_id` text DEFAULT 'classic-modern' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_clients_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_clients_default_seller_profile_id_seller_profiles_id_fk` FOREIGN KEY (`default_seller_profile_id`) REFERENCES `seller_profiles`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_clients_default_bank_account_id_bank_accounts_id_fk` FOREIGN KEY (`default_bank_account_id`) REFERENCES `bank_accounts`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`seller_profile_id` text,
	`client_id` text,
	`bank_account_id` text,
	`number` text NOT NULL,
	`issue_date` text NOT NULL,
	`due_date` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`currency` text DEFAULT 'EUR' NOT NULL,
	`template_id` text DEFAULT 'classic-modern' NOT NULL,
	`total_cents` integer DEFAULT 0 NOT NULL,
	`snapshot_json` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_invoices_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_invoices_seller_profile_id_seller_profiles_id_fk` FOREIGN KEY (`seller_profile_id`) REFERENCES `seller_profiles`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_invoices_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_invoices_bank_account_id_bank_accounts_id_fk` FOREIGN KEY (`bank_account_id`) REFERENCES `bank_accounts`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `seller_profiles` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`label` text NOT NULL,
	`legal_name` text NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`tax_no` text DEFAULT '' NOT NULL,
	`reg_no` text DEFAULT '' NOT NULL,
	`logo_data_url` text,
	`is_default` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_seller_profiles_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL UNIQUE,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	CONSTRAINT `fk_session_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`email` text NOT NULL UNIQUE,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer,
	`updated_at` integer
);
--> statement-breakpoint
CREATE INDEX `account_user_id_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE INDEX `bank_accounts_user_idx` ON `bank_accounts` (`user_id`);--> statement-breakpoint
CREATE INDEX `bank_accounts_seller_idx` ON `bank_accounts` (`seller_profile_id`);--> statement-breakpoint
CREATE INDEX `clients_user_idx` ON `clients` (`user_id`);--> statement-breakpoint
CREATE INDEX `invoices_user_date_idx` ON `invoices` (`user_id`,`issue_date`);--> statement-breakpoint
CREATE UNIQUE INDEX `invoices_user_number_idx` ON `invoices` (`user_id`,`number`);--> statement-breakpoint
CREATE INDEX `seller_profiles_user_idx` ON `seller_profiles` (`user_id`);--> statement-breakpoint
CREATE INDEX `session_user_id_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);