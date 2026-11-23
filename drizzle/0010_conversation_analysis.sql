CREATE TABLE `conversation_blocks` (
	`client_id` integer NOT NULL,
	`phone` text NOT NULL,
	`kind` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`client_id`, `phone`),
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `conversation_messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`conversation_id` integer NOT NULL,
	`client_id` integer NOT NULL,
	`wa_id` text NOT NULL,
	`sender` text NOT NULL,
	`sent_at` integer NOT NULL,
	`kind` text NOT NULL,
	`content` text DEFAULT 'nenhum' NOT NULL,
	`audio_seconds` integer,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `conversation_messages_client_wa_idx` ON `conversation_messages` (`client_id`,`wa_id`);--> statement-breakpoint
CREATE INDEX `conversation_messages_conv_sent_idx` ON `conversation_messages` (`conversation_id`,`sent_at`);--> statement-breakpoint
CREATE TABLE `conversations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`client_id` integer NOT NULL,
	`phone` text NOT NULL,
	`started_by` text NOT NULL,
	`started_at` integer NOT NULL,
	`first_client_at` integer,
	`last_message_at` integer NOT NULL,
	`last_sender` text NOT NULL,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `conversations_client_phone_idx` ON `conversations` (`client_id`,`phone`);--> statement-breakpoint
CREATE INDEX `conversations_client_started_idx` ON `conversations` (`client_id`,`started_at`);--> statement-breakpoint
CREATE TABLE `reading_note_criteria` (
	`conversation_id` integer NOT NULL,
	`option_id` integer NOT NULL,
	`rating` text NOT NULL,
	PRIMARY KEY(`conversation_id`, `option_id`),
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`option_id`) REFERENCES `reading_options`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `reading_note_objections` (
	`conversation_id` integer NOT NULL,
	`option_id` integer NOT NULL,
	PRIMARY KEY(`conversation_id`, `option_id`),
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`option_id`) REFERENCES `reading_options`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `reading_notes` (
	`conversation_id` integer PRIMARY KEY NOT NULL,
	`lead_quality` text,
	`loss_reason_id` integer,
	`good_example` integer DEFAULT false NOT NULL,
	`needs_training` integer DEFAULT false NOT NULL,
	`observation` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`loss_reason_id`) REFERENCES `reading_options`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `reading_options` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`position` integer NOT NULL,
	`hidden` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX `reading_options_kind_pos_idx` ON `reading_options` (`kind`,`position`);--> statement-breakpoint
ALTER TABLE `clients` ADD `conversation_mode` text DEFAULT 'off' NOT NULL;--> statement-breakpoint
ALTER TABLE `clients` ADD `conversation_consent_by` text;--> statement-breakpoint
ALTER TABLE `clients` ADD `conversation_consent_at` integer;--> statement-breakpoint
ALTER TABLE `clients` ADD `business_hours` text;
--> statement-breakpoint
-- The reading-note lists approved for the first release (global, editable in /admin).
INSERT INTO `reading_options` (`kind`, `name`, `position`) VALUES
  ('motivo', 'Preço', 0),
  ('motivo', 'Prazo ou entrega', 1),
  ('motivo', 'Sem estoque ou sem o produto', 2),
  ('motivo', 'Comprou do concorrente', 3),
  ('motivo', 'Sem urgência, só pesquisando', 4),
  ('motivo', 'Lead sumiu', 5),
  ('motivo', 'A loja não respondeu ou demorou demais', 6),
  ('motivo', 'Fora da região', 7),
  ('motivo', 'Outro', 8),
  ('objecao', 'Preço alto ou pediu desconto', 0),
  ('objecao', 'Frete ou prazo', 1),
  ('objecao', 'Desconfiança ou garantia', 2),
  ('objecao', 'Comparando com concorrente', 3),
  ('objecao', 'Precisa consultar outra pessoa', 4),
  ('objecao', 'Forma de pagamento', 5),
  ('objecao', 'Dúvida técnica sem resposta', 6),
  ('criterio', 'Abertura', 0),
  ('criterio', 'Descoberta', 1),
  ('criterio', 'Oferta', 2),
  ('criterio', 'Objeções', 3),
  ('criterio', 'Condução', 4),
  ('criterio', 'Follow-up', 5);
