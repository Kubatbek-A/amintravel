CREATE TABLE "attachments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"message_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"mime_type" text,
	"file_name" text,
	"size" bigint,
	"duration" integer,
	"storage_key" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attachments_status_check" CHECK ("attachments"."status" in ('pending', 'stored', 'failed')),
	CONSTRAINT "attachments_position_check" CHECK ("attachments"."position" >= 0),
	CONSTRAINT "attachments_size_check" CHECK ("attachments"."size" >= 0),
	CONSTRAINT "attachments_duration_check" CHECK ("attachments"."duration" >= 0),
	CONSTRAINT "attachments_storage_key_check" CHECK (("attachments"."status" = 'stored') = ("attachments"."storage_key" is not null))
);
--> statement-breakpoint
CREATE TABLE "channel_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"channel" text NOT NULL,
	"source_id" text NOT NULL,
	"event" text NOT NULL,
	"payload" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	CONSTRAINT "channel_events_channel_check" CHECK ("channel_events"."channel" in ('whatsapp'))
);
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"customer_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"mode" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"preexisting" boolean DEFAULT false NOT NULL,
	"assigned_manager_id" uuid,
	"last_message_at" timestamp with time zone,
	"last_customer_message_at" timestamp with time zone,
	"unread_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversations_channel_check" CHECK ("conversations"."channel" in ('whatsapp')),
	CONSTRAINT "conversations_mode_check" CHECK ("conversations"."mode" in ('ai', 'human')),
	CONSTRAINT "conversations_status_check" CHECK ("conversations"."status" in ('open', 'closed')),
	CONSTRAINT "conversations_unread_count_check" CHECK ("conversations"."unread_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "customer_identities" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"customer_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"kind" text NOT NULL,
	"external_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_identities_channel_check" CHECK ("customer_identities"."channel" in ('whatsapp')),
	CONSTRAINT "customer_identities_kind_check" CHECK ("customer_identities"."kind" in ('phone', 'lid')),
	CONSTRAINT "customer_identities_phone_check" CHECK ("customer_identities"."kind" <> 'phone' or "customer_identities"."external_id" ~ '^[1-9][0-9]{7,14}$')
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text,
	"phone" text,
	"language" text,
	"consent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_phone_check" CHECK ("customers"."phone" ~ '^[1-9][0-9]{7,14}$'),
	CONSTRAINT "customers_language_check" CHECK ("customers"."language" in ('ru', 'ky'))
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"direction" text NOT NULL,
	"author" text NOT NULL,
	"manager_id" uuid,
	"type" text NOT NULL,
	"text" text,
	"edit_history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"transcript" text,
	"edited_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"external_id" text,
	"status" text NOT NULL,
	"error" text,
	"occurred_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_channel_check" CHECK ("messages"."channel" in ('whatsapp')),
	CONSTRAINT "messages_direction_check" CHECK ("messages"."direction" in ('in', 'out')),
	CONSTRAINT "messages_author_check" CHECK ("messages"."author" in ('customer', 'ai', 'manager', 'system')),
	CONSTRAINT "messages_type_check" CHECK ("messages"."type" in ('text', 'image', 'audio', 'video', 'document', 'other')),
	CONSTRAINT "messages_status_check" CHECK ("messages"."status" in ('received', 'queued', 'sent', 'delivered', 'read', 'failed', 'cancelled')),
	CONSTRAINT "messages_direction_author_check" CHECK (("messages"."direction" = 'in') = ("messages"."author" = 'customer')),
	CONSTRAINT "messages_direction_status_check" CHECK (("messages"."direction" = 'in') = ("messages"."status" = 'received')),
	CONSTRAINT "messages_manager_id_check" CHECK ("messages"."manager_id" is null or "messages"."author" = 'manager')
);
--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_assigned_manager_id_managers_id_fk" FOREIGN KEY ("assigned_manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_identities" ADD CONSTRAINT "customer_identities_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attachments_message_id_position_key" ON "attachments" USING btree ("message_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "channel_events_channel_source_id_key" ON "channel_events" USING btree ("channel","source_id");--> statement-breakpoint
CREATE INDEX "channel_events_received_at_idx" ON "channel_events" USING btree ("received_at");--> statement-breakpoint
CREATE UNIQUE INDEX "conversations_customer_id_channel_key" ON "conversations" USING btree ("customer_id","channel");--> statement-breakpoint
CREATE INDEX "conversations_last_message_at_idx" ON "conversations" USING btree ("last_message_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_identities_channel_kind_external_id_key" ON "customer_identities" USING btree ("channel","kind","external_id");--> statement-breakpoint
CREATE INDEX "customer_identities_customer_id_idx" ON "customer_identities" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "customers_phone_idx" ON "customers" USING btree ("phone") WHERE "customers"."phone" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "messages_channel_external_id_key" ON "messages" USING btree ("channel","external_id");--> statement-breakpoint
CREATE INDEX "messages_conversation_id_occurred_at_idx" ON "messages" USING btree ("conversation_id","occurred_at","id");