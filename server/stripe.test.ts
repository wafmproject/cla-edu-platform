import { describe, it, expect, vi, beforeEach } from "vitest";
import type { TrpcContext } from "./_core/context";

/**
 * Real integration tests for stripe.router.ts — these actually call the
 * router (via appRouter.createCaller) and assert on its real behavior,
 * with the Stripe SDK and payment-config mocked so no live API calls or
 * database are needed. This replaces a previous version of this file where
 * every test was a tautology (expect(true).toBe(true), plain arithmetic
 * checks) that never touched the actual router code.
 */

const mockCheckoutSessionsCreate = vi.fn();
const mockSubscriptionsCancel = vi.fn();
const mockPromotionCodesList = vi.fn();
const mockInvoicesRetrieve = vi.fn();
const mockRefundsCreate = vi.fn();

vi.mock("stripe", () => {
  return {
    default: vi.fn().mockImplementation(() => ({
      checkout: { sessions: { create: mockCheckoutSessionsCreate } },
      subscriptions: { cancel: mockSubscriptionsCancel },
      promotionCodes: { list: mockPromotionCodesList },
      invoices: { retrieve: mockInvoicesRetrieve },
      refunds: { create: mockRefundsCreate },
      webhooks: { constructEvent: vi.fn() },
    })),
  };
});

vi.mock("./_core/payment-config", () => ({
  isProviderReady: vi.fn(),
}));

vi.mock("./_core/env", () => ({
  ENV: {
    stripeSecretKey: "sk_test_fake_key_for_tests",
    stripeWebhookSecret: "whsec_fake",
  },
}));

vi.mock("./db", () => ({
  getDb: vi.fn(),
}));

// Imported after the mocks above so they take effect.
const { appRouter } = await import("./routers");
const { isProviderReady } = await import("./_core/payment-config");
const { getDb } = await import("./db");

function buildContext(): TrpcContext {
  return {
    user: {
      id: 1,
      openId: "test-user-1",
      email: "test@example.com",
      name: "Test User",
      loginMethod: "email",
      passwordHash: null,
      emailVerified: true,
      role: "user" as const,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: { host: "localhost:3000" } } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

describe("Stripe Payment Router (real integration)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Provider gating", () => {
    it("rejects checkout when Stripe is disabled in payment-config", async () => {
      vi.mocked(isProviderReady).mockResolvedValue(false);
      const caller = appRouter.createCaller(buildContext());

      await expect(
        caller.stripe.createCheckoutSession({
          courseId: 1,
          courseName: "Python Basics",
          coursePrice: 49.99,
          origin: "https://codelearnify.com",
        })
      ).rejects.toThrow(/not currently enabled/i);

      // Confirms the guard actually short-circuits before ever touching the Stripe SDK.
      expect(mockCheckoutSessionsCreate).not.toHaveBeenCalled();
    });
  });

  describe("createCheckoutSession", () => {
    beforeEach(() => {
      vi.mocked(isProviderReady).mockResolvedValue(true);
    });

    it("creates a real Stripe Checkout Session with the correct amount and metadata", async () => {
      mockCheckoutSessionsCreate.mockResolvedValue({
        id: "cs_test_123",
        url: "https://checkout.stripe.com/pay/cs_test_123",
      });

      const caller = appRouter.createCaller(buildContext());
      const result = await caller.stripe.createCheckoutSession({
        courseId: 42,
        courseName: "Python Basics",
        coursePrice: 49.99,
        origin: "https://codelearnify.com",
      });

      expect(result).toEqual({
        checkoutUrl: "https://checkout.stripe.com/pay/cs_test_123",
        sessionId: "cs_test_123",
      });

      // Assert on the ACTUAL call the router made to Stripe, not a
      // hardcoded expectation independent of the code.
      expect(mockCheckoutSessionsCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: "payment",
          line_items: [
            expect.objectContaining({
              price_data: expect.objectContaining({
                unit_amount: 4999, // $49.99 -> cents, catches off-by-factor-of-100 bugs
              }),
            }),
          ],
          metadata: expect.objectContaining({ userId: "1", courseId: "42", kind: "course" }),
        })
      );
    });
  });

  describe("createSubscription", () => {
    beforeEach(() => {
      vi.mocked(isProviderReady).mockResolvedValue(true);
    });

    it.each([
      ["basic", 999],
      ["pro", 2999],
      ["enterprise", 9999],
    ] as const)("creates a recurring session for the %s plan at the correct price", async (plan, expectedCents) => {
      mockCheckoutSessionsCreate.mockResolvedValue({ id: "cs_sub_1", url: "https://checkout.stripe.com/pay/cs_sub_1" });

      const caller = appRouter.createCaller(buildContext());
      const result = await caller.stripe.createSubscription({ plan, origin: "https://codelearnify.com" });

      expect(result.plan).toBe(plan);
      expect(mockCheckoutSessionsCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: "subscription",
          line_items: [
            expect.objectContaining({
              price_data: expect.objectContaining({
                unit_amount: expectedCents,
                recurring: { interval: "month" },
              }),
            }),
          ],
        })
      );
    });
  });

  describe("cancelSubscription", () => {
    it("throws when the user has no Stripe subscription on record", async () => {
      vi.mocked(isProviderReady).mockResolvedValue(true);
      vi.mocked(getDb).mockResolvedValue(undefined as any);
      const caller = appRouter.createCaller(buildContext());

      // Simulates the "no database available" case explicitly (rather than
      // depending on whether DATABASE_URL happens to be set in the ambient
      // shell running the suite) — the router should surface a clear error
      // rather than silently pretending to cancel something.
      await expect(caller.stripe.cancelSubscription()).rejects.toThrow();
      expect(mockSubscriptionsCancel).not.toHaveBeenCalled();
    });
  });

  describe("getSubscription / getPaymentHistory without a database", () => {
    beforeEach(() => {
      vi.mocked(getDb).mockResolvedValue(undefined as any);
    });

    it("getSubscription degrades gracefully to null instead of throwing", async () => {
      const caller = appRouter.createCaller(buildContext());
      const result = await caller.stripe.getSubscription();
      expect(result).toBeNull();
    });

    it("getPaymentHistory degrades gracefully to an empty list instead of throwing", async () => {
      const caller = appRouter.createCaller(buildContext());
      const result = await caller.stripe.getPaymentHistory();
      expect(result).toEqual({ payments: [] });
    });
  });

  describe("applyCoupon", () => {
    beforeEach(() => {
      vi.mocked(isProviderReady).mockResolvedValue(true);
    });

    it("rejects an unknown/expired coupon code (real Stripe promotion code lookup, not a hardcoded list)", async () => {
      mockPromotionCodesList.mockResolvedValue({ data: [] });
      const caller = appRouter.createCaller(buildContext());

      await expect(caller.stripe.applyCoupon({ code: "NOTREAL", amount: 100 })).rejects.toThrow(/invalid or expired/i);
    });

    it("applies a real percent-off promotion code correctly", async () => {
      mockPromotionCodesList.mockResolvedValue({
        data: [{ promotion: { coupon: { percent_off: 20 } } }],
      });
      const caller = appRouter.createCaller(buildContext());

      const result = await caller.stripe.applyCoupon({ code: "SUMMER20", amount: 100 });
      expect(result.discount).toBe(20);
      expect(result.discountAmount).toBe(20);
      expect(result.finalAmount).toBe(80);
    });
  });

  describe("updatePaymentMethod", () => {
    it("honestly reports as not implemented rather than faking success", async () => {
      const caller = appRouter.createCaller(buildContext());
      await expect(caller.stripe.updatePaymentMethod({ paymentMethodId: "pm_123" })).rejects.toThrow(/isn't wired up/i);
    });
  });
});
