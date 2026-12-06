CREATE TABLE "stored_file" (
	"user_id" text NOT NULL,
	"storage_key" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"unused_at" timestamp,
	CONSTRAINT "stored_file_user_id_storage_key_pk" PRIMARY KEY("user_id","storage_key")
);
--> statement-breakpoint
ALTER TABLE "stored_file" ADD CONSTRAINT "stored_file_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stored_file_unused_at_idx" ON "stored_file" USING btree ("unused_at");