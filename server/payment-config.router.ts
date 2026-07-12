import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, router } from "./_core/trpc";
import {
  getDefaultProvider,
  listProviderStatus,
  setDefaultProvider,
  setProviderEnabled,
  type PaymentProvider,
} from "./_core/payment-config";

/** Only super_admin can view/change payment provider settings. */
const superAdminProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  if (ctx.user.role !== "super_admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Super admin access required" });
  }
  return next();
});

export const paymentConfigRouter = router({
  /**
   * Shows all 3 providers with their enabled/default state and whether real
   * API credentials are configured in the environment (never exposes the
   * actual secret values — just whether they're present).
   */
  list: superAdminProcedure.query(async () => {
    const statuses = await listProviderStatus();
    const defaultProvider = await getDefaultProvider();
    return { providers: statuses, defaultProvider };
  }),

  /** Turn a specific provider on or off. Any combination of 1, 2, or 3 can be enabled at once. */
  toggle: superAdminProcedure
    .input(z.object({ provider: z.enum(["stripe", "paypal", "paddle"]), enabled: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      await setProviderEnabled(input.provider as PaymentProvider, input.enabled, ctx.user.id);
      return { success: true };
    }),

  /** Sets which enabled provider is offered first / used when the student doesn't pick one explicitly. */
  setDefault: superAdminProcedure
    .input(z.object({ provider: z.enum(["stripe", "paypal", "paddle"]) }))
    .mutation(async ({ input, ctx }) => {
      await setDefaultProvider(input.provider as PaymentProvider, ctx.user.id);
      return { success: true };
    }),

  /**
   * Public-safe list of currently usable (enabled + credentials present)
   * providers, for the checkout page to render the right buttons. No auth
   * required — a student needs this before logging in isn't relevant here
   * since checkout requires login anyway, but keeping it protected is
   * simplest and consistent with the rest of checkout flow.
   */
  available: protectedProcedure.query(async () => {
    const statuses = await listProviderStatus();
    const defaultProvider = await getDefaultProvider();
    return {
      providers: statuses.filter(s => s.ready).map(s => s.provider),
      defaultProvider,
    };
  }),
});
