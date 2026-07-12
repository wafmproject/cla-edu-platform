import { router, protectedProcedure } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { users } from "../drizzle/schema";
import { ENV } from "./_core/env";
import { isProviderReady } from "./_core/payment-config";

const PAYPAL_BASE_URL = ENV.paypalMode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";

async function assertPaypalEnabled() {
  if (!(await isProviderReady("paypal"))) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "PayPal is not currently enabled. An admin needs to turn it on in payment settings.",
    });
  }
}

/** Exchanges client id/secret for a short-lived OAuth access token, per PayPal's REST API. */
async function getPaypalAccessToken(): Promise<string> {
  if (!ENV.paypalClientId || !ENV.paypalClientSecret) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PayPal is not configured (missing client id/secret)." });
  }

  const response = await fetch(`${PAYPAL_BASE_URL}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${ENV.paypalClientId}:${ENV.paypalClientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `PayPal auth failed: ${response.status} ${text.slice(0, 200)}` });
  }

  const data = (await response.json()) as { access_token: string };
  return data.access_token;
}

const PLAN_PRICES: Record<"basic" | "pro" | "enterprise", number> = {
  basic: 9.99,
  pro: 29.99,
  enterprise: 99.99,
};

export const paypalRouter = router({
  /**
   * Creates a PayPal Order (v2 Orders API) for a one-time course purchase.
   * Returns the approval URL to redirect the student to.
   */
  createOrder: protectedProcedure
    .input(
      z.object({
        courseId: z.number(),
        courseName: z.string(),
        coursePrice: z.number().positive(),
        origin: z.string().url(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      await assertPaypalEnabled();
      const accessToken = await getPaypalAccessToken();

      const response = await fetch(`${PAYPAL_BASE_URL}/v2/checkout/orders`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          intent: "CAPTURE",
          purchase_units: [
            {
              custom_id: `course:${input.courseId}:user:${ctx.user.id}`,
              description: input.courseName,
              amount: { currency_code: "USD", value: input.coursePrice.toFixed(2) },
            },
          ],
          application_context: {
            return_url: `${input.origin}/checkout/paypal/success`,
            cancel_url: `${input.origin}/checkout/cancelled`,
          },
        }),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `PayPal order creation failed: ${text.slice(0, 300)}` });
      }

      const order = (await response.json()) as { id: string; links: Array<{ rel: string; href: string }> };
      const approvalUrl = order.links.find(l => l.rel === "approve")?.href;

      return { orderId: order.id, checkoutUrl: approvalUrl };
    }),

  /**
   * Creates a PayPal subscription checkout. Note: PayPal subscriptions
   * require a pre-existing Plan ID (created once in the PayPal dashboard per
   * tier), unlike Stripe where prices can be created inline. Set
   * PAYPAL_PLAN_ID_BASIC / _PRO / _ENTERPRISE once those exist.
   */
  createSubscription: protectedProcedure
    .input(z.object({ plan: z.enum(["basic", "pro", "enterprise"]), origin: z.string().url() }))
    .mutation(async ({ input, ctx }) => {
      await assertPaypalEnabled();
      const planId = process.env[`PAYPAL_PLAN_ID_${input.plan.toUpperCase()}`];
      if (!planId) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `No PayPal billing plan configured for "${input.plan}". Create one in the PayPal dashboard and set PAYPAL_PLAN_ID_${input.plan.toUpperCase()}.`,
        });
      }

      const accessToken = await getPaypalAccessToken();
      const response = await fetch(`${PAYPAL_BASE_URL}/v1/billing/subscriptions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          plan_id: planId,
          custom_id: `user:${ctx.user.id}:plan:${input.plan}`,
          application_context: {
            return_url: `${input.origin}/checkout/paypal/success`,
            cancel_url: `${input.origin}/checkout/cancelled`,
          },
        }),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `PayPal subscription creation failed: ${text.slice(0, 300)}` });
      }

      const sub = (await response.json()) as { id: string; links: Array<{ rel: string; href: string }> };
      const approvalUrl = sub.links.find(l => l.rel === "approve")?.href;

      return { subscriptionId: sub.id, checkoutUrl: approvalUrl, price: PLAN_PRICES[input.plan] };
    }),

  /**
   * Captures payment for an approved order (call this after the student
   * returns from PayPal's approval flow). This is the one-time-purchase
   * equivalent of the Stripe webhook.
   */
  captureOrder: protectedProcedure.input(z.object({ orderId: z.string() })).mutation(async ({ input }) => {
    await assertPaypalEnabled();
    const accessToken = await getPaypalAccessToken();

    const response = await fetch(`${PAYPAL_BASE_URL}/v2/checkout/orders/${input.orderId}/capture`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `PayPal capture failed: ${text.slice(0, 300)}` });
    }

    const result = (await response.json()) as { status: string };

    // Course/mentorship access grant: same follow-up as Stripe's
    // handlePaymentSuccess — needs a course-access table (see MIGRATION.md).

    return { success: result.status === "COMPLETED", status: result.status };
  }),

  cancelSubscription: protectedProcedure
    .input(z.object({ paypalSubscriptionId: z.string(), reason: z.string().default("User requested cancellation") }))
    .mutation(async ({ input, ctx }) => {
      await assertPaypalEnabled();
      const accessToken = await getPaypalAccessToken();

      const response = await fetch(`${PAYPAL_BASE_URL}/v1/billing/subscriptions/${input.paypalSubscriptionId}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ reason: input.reason }),
      });

      if (!response.ok && response.status !== 204) {
        const text = await response.text().catch(() => "");
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `PayPal cancellation failed: ${text.slice(0, 300)}` });
      }

      const db = await getDb();
      if (db) {
        await db.update(users).set({ subscriptionStatus: "cancelled" }).where(eq(users.id, ctx.user.id));
      }

      return { success: true, effectiveDate: new Date() };
    }),
});
