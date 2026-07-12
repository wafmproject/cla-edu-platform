import { router, protectedProcedure, publicProcedure } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { users } from "../drizzle/schema";
import { ENV } from "./_core/env";
import { isProviderReady } from "./_core/payment-config";

const PADDLE_BASE_URL =
  ENV.paddleEnvironment === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";

async function assertPaddleEnabled() {
  if (!(await isProviderReady("paddle"))) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Paddle is not currently enabled. An admin needs to turn it on in payment settings.",
    });
  }
}

function requireApiKey(): string {
  if (!ENV.paddleApiKey) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Paddle is not configured (missing PADDLE_API_KEY)." });
  }
  return ENV.paddleApiKey;
}

async function paddleRequest(path: string, init: RequestInit) {
  const apiKey = requireApiKey();
  const response = await fetch(`${PADDLE_BASE_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `Paddle request failed: ${response.status} ${text.slice(0, 300)}` });
  }

  return response.json();
}

/**
 * Creates a Paddle transaction. Paddle, like PayPal, requires pre-existing
 * Price IDs set up in the dashboard (unlike Stripe, which can create prices
 * inline) — set PADDLE_PRICE_ID_COURSE as a generic one-time price, or use
 * per-course pricing once that's built out (see MIGRATION.md).
 */
export const paddleRouter = router({
  createCheckout: protectedProcedure
    .input(
      z.object({
        courseId: z.number(),
        courseName: z.string(),
        origin: z.string().url(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      await assertPaddleEnabled();
      const priceId = process.env.PADDLE_PRICE_ID_COURSE;
      if (!priceId) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "No Paddle price configured. Create one in the Paddle dashboard and set PADDLE_PRICE_ID_COURSE.",
        });
      }

      const transaction = (await paddleRequest("/transactions", {
        method: "POST",
        body: JSON.stringify({
          items: [{ price_id: priceId, quantity: 1 }],
          custom_data: { userId: String(ctx.user.id), courseId: String(input.courseId), kind: "course" },
        }),
      })) as { data: { id: string; checkout?: { url: string } } };

      return { transactionId: transaction.data.id, checkoutUrl: transaction.data.checkout?.url };
    }),

  createSubscription: protectedProcedure
    .input(z.object({ plan: z.enum(["basic", "pro", "enterprise"]), origin: z.string().url() }))
    .mutation(async ({ input, ctx }) => {
      await assertPaddleEnabled();
      const priceId = process.env[`PADDLE_PRICE_ID_${input.plan.toUpperCase()}`];
      if (!priceId) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `No Paddle price configured for "${input.plan}". Create one in the Paddle dashboard and set PADDLE_PRICE_ID_${input.plan.toUpperCase()}.`,
        });
      }

      const transaction = (await paddleRequest("/transactions", {
        method: "POST",
        body: JSON.stringify({
          items: [{ price_id: priceId, quantity: 1 }],
          custom_data: { userId: String(ctx.user.id), plan: input.plan, kind: "subscription" },
        }),
      })) as { data: { id: string; checkout?: { url: string } } };

      return { transactionId: transaction.data.id, checkoutUrl: transaction.data.checkout?.url };
    }),

  cancelSubscription: protectedProcedure
    .input(z.object({ paddleSubscriptionId: z.string() }))
    .mutation(async ({ input, ctx }) => {
      await assertPaddleEnabled();

      await paddleRequest(`/subscriptions/${input.paddleSubscriptionId}/cancel`, {
        method: "POST",
        body: JSON.stringify({ effective_from: "next_billing_period" }),
      });

      const db = await getDb();
      if (db) {
        await db.update(users).set({ subscriptionStatus: "cancelled" }).where(eq(users.id, ctx.user.id));
      }

      return { success: true, effectiveDate: new Date() };
    }),

  /**
   * Real Paddle webhook handler — verifies the HMAC-SHA256 signature (the
   * Paddle-Signature header) before trusting the payload. Like Stripe, this
   * needs the raw request body; wire it to a raw-body Express route rather
   * than tRPC's JSON parsing in production (see MIGRATION.md).
   */
  handleWebhook: publicProcedure
    .input(z.object({ rawBody: z.string(), signature: z.string() }))
    .mutation(async ({ input }) => {
      const webhookSecret = process.env.PADDLE_WEBHOOK_SECRET;
      if (!webhookSecret) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PADDLE_WEBHOOK_SECRET not configured." });
      }

      const { createHmac } = await import("crypto");
      // Paddle-Signature header format: "ts=<timestamp>;h1=<hmac>"
      const parts = Object.fromEntries(input.signature.split(";").map(p => p.split("=") as [string, string]));
      const signedPayload = `${parts.ts}:${input.rawBody}`;
      const expectedHmac = createHmac("sha256", webhookSecret).update(signedPayload).digest("hex");

      if (expectedHmac !== parts.h1) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Webhook signature verification failed." });
      }

      const event = JSON.parse(input.rawBody) as { event_type: string; data: any };

      if (event.event_type === "transaction.completed") {
        const userId = Number(event.data?.custom_data?.userId);
        const kind = event.data?.custom_data?.kind;
        const db = await getDb();
        if (db && userId && kind === "subscription") {
          await db.update(users).set({ subscriptionTier: "premium", subscriptionStatus: "active" }).where(eq(users.id, userId));
        }
        // Course purchases: same course-access follow-up noted for Stripe/PayPal.
      }

      return { success: true, eventType: event.event_type };
    }),
});
