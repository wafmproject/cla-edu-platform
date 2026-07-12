CREATE TABLE `paymentProviderConfig` (
	`id` int AUTO_INCREMENT NOT NULL,
	`provider` enum('stripe','paypal','paddle') NOT NULL,
	`enabled` boolean NOT NULL DEFAULT false,
	`isDefault` boolean NOT NULL DEFAULT false,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`updatedBy` int,
	CONSTRAINT `paymentProviderConfig_id` PRIMARY KEY(`id`),
	CONSTRAINT `paymentProviderConfig_provider_unique` UNIQUE(`provider`)
);
