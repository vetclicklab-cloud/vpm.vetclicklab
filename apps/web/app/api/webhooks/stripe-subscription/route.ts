import { createSubscriptionWebhookHandler } from "@/lib/billing/subscription-webhook";

/** Subscriptions on the original Stripe account keep their own signing secret. */
export const POST = createSubscriptionWebhookHandler("legacy");
