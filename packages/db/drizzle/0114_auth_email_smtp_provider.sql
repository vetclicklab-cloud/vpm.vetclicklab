SET LOCAL lock_timeout = '5s';--> statement-breakpoint
SET LOCAL statement_timeout = '5min';--> statement-breakpoint
ALTER TABLE "auth_email_attempts" DROP CONSTRAINT "auth_email_attempts_provider_check";--> statement-breakpoint
ALTER TABLE "auth_email_attempts" ADD CONSTRAINT "auth_email_attempts_provider_check" CHECK ("auth_email_attempts"."provider" in ('resend', 'smtp', 'console'));