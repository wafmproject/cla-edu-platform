import { router, protectedProcedure, publicProcedure } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import Stripe from "stripe";
import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { subscriptions, users } from "../drizzle/schema";
import { ENV } from "./_core/env";
import { isProviderReady } from "./_core/payment-config";

let stripeClient: Stripe | null = null;
function getStripe(): Stripe {
  if (!ENV.stripeSecretKey) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Stripe is not configured (missing STRIPE_SECRET_KEY)." });
  }
  if (!stripeClient) stripeClient = new Stripe(ENV.stripeSecretKey);
  return stripeClient;
}

async function assertStripeEnabled() {
  if (!(await isProviderReady("stripe"))) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Stripe is not currently enabled. An admin needs to turn it on in payment settings.",
    });
  }
}

const PLAN_PRICES: Record<"basic" | "pro" | "enterprise", number> = {
  basic: 9.99,
  pro: 29.99,
  enterprise: 99.99,
};

export const stripeRouter = router({
  createCheckoutSession: protectedProcedure
    .input(
      z.object({
        courseId: z.number(),
        courseName: z.string(),
        coursePrice: z.number().positive(),
        origin: z.string().url(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      await assertStripeEnabled();
      const stripe = getStripe();

      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        payment_method_types: ["card"],
        line_items: [
          {
            price_data: {
              currency: "usd",
              product_data: { name: input.courseName },
              unit_amount: Math.round(input.coursePrice * 100),
            },
            quantity: 1,
          },
        ],
        metadata: { userId: String(ctx.user.id), courseId: String(input.courseId), kind: "course" },
        success_url: `${input.origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${input.origin}/checkout/cancelled`,
      });

      return { checkoutUrl: session.url, sessionId: session.id };
    }),

  createMentorshipCheckout: protectedProcedure
    .input(
      z.object({
        mentorId: z.number(),
        sessionDuration: z.number().positive(),
        hourlyRate: z.number().positive(),
        origin: z.string().url(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      await assertStripeEnabled();
      const stripe = getStripe();
      const totalPrice = (input.sessionDuration / 60) * input.hourlyRate;

      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        payment_method_types: ["card"],
        line_items: [
          {
            price_data: {
              currency: "usd",
              product_data: { name: `Mentorship session (${input.sessionDuration} min)` },
              unit_amount: Math.round(totalPrice * 100),
            },
            quantity: 1,
          },
        ],
        metadata: { userId: String(ctx.user.id), mentorId: String(input.mentorId), kind: "mentorship" },
        success_url: `${input.origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${input.origin}/checkout/cancelled`,
      });

      return { checkoutUrl: session.url, sessionId: session.id, totalPrice };
    }),

  createSubscription: protectedProcedure
    .input(z.object({ plan: z.enum(["basic", "pro", "enterprise"]), origin: z.string().url() }))
    .mutation(async ({ input, ctx }) => {
      await assertStripeEnabled();
      const stripe = getStripe();
      const price = PLAN_PRICES[input.plan];

      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        payment_method_types: ["card"],
        line_items: [
          {
            price_data: {
              currency: "usd",
              product_data: { name: `Codelearnify ${input.plan} plan` },
              unit_amount: Math.round(price * 100),
              recurring: { interval: "month" },
            },
            quantity: 1,
          },
        ],
        metadata: { userId: String(ctx.user.id), plan: input.plan, kind: "subscription" },
        success_url: `${input.origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${input.origin}/checkout/cancelled`,
      });

      return { checkoutUrl: session.url, sessionId: session.id, price, plan: input.plan };
    }),

  /**
   * Real Stripe webhook handler — verifies the signature (never trust
   * unverified webhook bodies) and updates the subscriptions/users tables
   * on checkout completion. Wire this to a raw-body Express route (see
   * MIGRATION.md) since Stripe requires the unparsed request body for
   * signature verification; tRPC's JSON body parsing won't work for this in
   * production. This procedure is kept for local/manual testing only.
   */
  handlePaymentSuccess: publicProcedure
    .input(z.object({ rawBody: z.string(), signature: z.string() }))
    .mutation(async ({ input }) => {
      if (!ENV.stripeWebhookSecret) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "STRIPE_WEBHOOK_SECRET not configured." });
      }
      const stripe = getStripe();

      let event: Stripe.Event;
      try {
        event = stripe.webhooks.constructEvent(input.rawBody, input.signature, ENV.stripeWebhookSecret);
      } catch (err) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `Webhook signature verification failed: ${err}` });
      }

      if (event.type === "checkout.session.completed") {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = Number(session.metadata?.userId);
        const kind = session.metadata?.kind;

        const db = await getDb();
        if (db && userId) {
          if (kind === "subscription") {
            const plan = (session.metadata?.plan as "basic" | "pro" | "enterprise") ?? "basic";
            await db.insert(subscriptions).values({
              userId,
              stripeSubscriptionId: typeof session.subscription === "string" ? session.subscription : null,
              stripeCustomerId: typeof session.customer === "string" ? session.customer : null,
              plan: plan === "basic" ? "free" : "premium", // map to this schema's plan enum
              status: "active",
            });
            await db.update(users).set({ subscriptionTier: "premium", subscriptionStatus: "active" }).where(eq(users.id, userId));
          }
          // Course/mentorship purchases: record access grant here once a
          // course-access table exists — not yet wired (see MIGRATION.md).
        }
      }

      return { success: true, eventType: event.type };
    }),

  getPaymentHistory: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { payments: [] };

    const rows = await db.select().from(subscriptions).where(eq(subscriptions.userId, ctx.user.id));
    return {
      payments: rows.map(r => ({
        id: r.id,
        date: r.startDate,
        plan: r.plan,
        status: r.status,
        stripeSubscriptionId: r.stripeSubscriptionId,
      })),
    };
  }),

  getSubscription: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return null;

    const [row] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, ctx.user.id))
      .orderBy(subscriptions.startDate)
      .limit(1);

    if (!row) return { plan: "free" as const, status: "active" as const };
    return { plan: row.plan, status: row.status, renewalDate: row.renewalDate, startDate: row.startDate };
  }),

  cancelSubscription: protectedProcedure.mutation(async ({ ctx }) => {
    await assertStripeEnabled();
    const stripe = getStripe();
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });

    const [row] = await db.select().from(subscriptions).where(eq(subscriptions.userId, ctx.user.id)).limit(1);
    if (!row?.stripeSubscriptionId) {
      throw new TRPCError({ code: "NOT_FOUND", message: "No active Stripe subscription found." });
    }

    await stripe.subscriptions.cancel(row.stripeSubscriptionId);
    await db.update(subscriptions).set({ status: "cancelled" }).where(eq(subscriptions.id, row.id));
    await db.update(users).set({ subscriptionStatus: "cancelled" }).where(eq(users.id, ctx.user.id));

    return { success: true, effectiveDate: new Date() };
  }),

  // --- Below: not yet reimplemented with real logic (see MIGRATION.md) ---
  // Kept as clearly-labeled placeholders rather than silently fake data.

  updatePaymentMethod: protectedProcedure
    .input(z.object({ paymentMethodId: z.string() }))
    .mutation(async () => {
      throw new TRPCError({
        code: "NOT_IMPLEMENTED",
        message: "Updating payment method isn't wired up yet — use the Stripe customer portal in the meantime.",
      });
    }),

  applyCoupon: protectedProcedure
    .input(z.object({ code: z.string(), amount: z.number().positive() }))
    .mutation(async ({ input }) => {
      // Real Stripe promotion codes, not a hardcoded list.
      await assertStripeEnabled();
      const stripe = getStripe();
      const promos = await stripe.promotionCodes.list({
        code: input.code,
        active: true,
        limit: 1,
        expand: ["data.promotion.coupon"],
      });
      const promo = promos.data[0];
      if (!promo) throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid or expired coupon code" });

      const coupon = promo.promotion.coupon;
      const percentOff = typeof coupon === "string" ? 0 : coupon?.percent_off ?? 0;
      const discountAmount = input.amount * (percentOff / 100);
      return {
        success: true,
        code: input.code,
        discount: percentOff,
        discountAmount,
        finalAmount: input.amount - discountAmount,
      };
    }),

  getInvoice: protectedProcedure.input(z.object({ invoiceId: z.string() })).query(async ({ input }) => {
    await assertStripeEnabled();
    const stripe = getStripe();
    const invoice = await stripe.invoices.retrieve(input.invoiceId);
    return {
      id: invoice.id,
      date: new Date(invoice.created * 1000),
      amount: (invoice.amount_paid ?? 0) / 100,
      status: invoice.status,
      items: invoice.lines.data.map(li => ({ description: li.description, quantity: li.quantity, price: (li.amount ?? 0) / 100 })),
    };
  }),

  requestRefund: protectedProcedure
    .input(z.object({ transactionId: z.string(), reason: z.string() }))
    .mutation(async ({ input }) => {
      await assertStripeEnabled();
      const stripe = getStripe();
      const refund = await stripe.refunds.create({ payment_intent: input.transactionId, reason: "requested_by_customer" });
      return { success: true, message: "Refund requested", refundId: refund.id, status: refund.status };
    }),
});
