/**
 * Manages which payment providers (Stripe/PayPal/Paddle) are active. A
 * super_admin can turn each on/off independently — 1, 2, or all 3 at once —
 * via paymentConfigRouter. This module is the shared source of truth that
 * stripe.router.ts / paypal.router.ts / paddle.router.ts and the health
 * checker all read from.
 */
import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { paymentProviderConfig } from "../../drizzle/schema";
import { ENV } from "./env";

export type PaymentProvider = "stripe" | "paypal" | "paddle";
export const ALL_PROVIDERS: PaymentProvider[] = ["stripe", "paypal", "paddle"];

/** Whether real API credentials exist in the environment for this provider (independent of the admin's on/off toggle). */
export function hasCredentials(provider: PaymentProvider): boolean {
  switch (provider) {
    case "stripe":
      return Boolean(ENV.stripeSecretKey);
    case "paypal":
      return Boolean(ENV.paypalClientId && ENV.paypalClientSecret);
    case "paddle":
      return Boolean(ENV.paddleApiKey);
  }
}

/** Reads the admin's enabled/default settings for every provider, defaulting to "off" for any not yet configured in the DB. */
export async function listProviderStatus(): Promise<
  Array<{ provider: PaymentProvider; enabled: boolean; isDefault: boolean; hasCredentials: boolean; ready: boolean }>
> {
  const db = await getDb();
  const rows = db ? await db.select().from(paymentProviderConfig) : [];
  const byProvider = new Map(rows.map(r => [r.provider, r]));

  return ALL_PROVIDERS.map(provider => {
    const row = byProvider.get(provider);
    const enabled = row?.enabled ?? false;
    const credentialsPresent = hasCredentials(provider);
    return {
      provider,
      enabled,
      isDefault: row?.isDefault ?? false,
      hasCredentials: credentialsPresent,
      ready: enabled && credentialsPresent,
    };
  });
}

/** A provider is actually usable only if the admin turned it on AND real credentials are configured. */
export async function isProviderReady(provider: PaymentProvider): Promise<boolean> {
  const statuses = await listProviderStatus();
  return statuses.find(s => s.provider === provider)?.ready ?? false;
}

export async function getReadyProviders(): Promise<PaymentProvider[]> {
  const statuses = await listProviderStatus();
  return statuses.filter(s => s.ready).map(s => s.provider);
}

export async function getDefaultProvider(): Promise<PaymentProvider | null> {
  const statuses = await listProviderStatus();
  const explicit = statuses.find(s => s.isDefault && s.ready);
  if (explicit) return explicit.provider;
  const firstReady = statuses.find(s => s.ready);
  return firstReady?.provider ?? null;
}

export async function setProviderEnabled(
  provider: PaymentProvider,
  enabled: boolean,
  adminUserId: number
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");

  const existing = await db
    .select()
    .from(paymentProviderConfig)
    .where(eq(paymentProviderConfig.provider, provider))
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(paymentProviderConfig)
      .set({ enabled, updatedBy: adminUserId })
      .where(eq(paymentProviderConfig.provider, provider));
  } else {
    await db.insert(paymentProviderConfig).values({ provider, enabled, updatedBy: adminUserId });
  }
}

export async function setDefaultProvider(provider: PaymentProvider, adminUserId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");

  // Only one provider can be default at a time.
  for (const p of ALL_PROVIDERS) {
    const existing = await db.select().from(paymentProviderConfig).where(eq(paymentProviderConfig.provider, p)).limit(1);
    const isDefault = p === provider;
    if (existing.length > 0) {
      await db
        .update(paymentProviderConfig)
        .set({ isDefault, updatedBy: adminUserId })
        .where(eq(paymentProviderConfig.provider, p));
    } else if (isDefault) {
      await db.insert(paymentProviderConfig).values({ provider: p, enabled: false, isDefault: true, updatedBy: adminUserId });
    }
  }
}
