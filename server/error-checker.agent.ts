/**
 * Health monitor for the Codelearnify platform. Runs periodic real checks
 * (not simulated) and, on failure, asks the LLM for a suggested fix — which
 * is logged for admin review, never auto-applied to the running system.
 * Auto-writing LLM-generated changes to a live production app without human
 * review is a real risk (a bad suggestion could take the site down further),
 * so this agent is deliberately advisory-only.
 */

import { invokeLLM } from "./_core/llm";
import { getDb } from "./db";
import { smtpService } from "./smtp-service";
import { ENV } from "./_core/env";
import { getReadyProviders } from "./_core/payment-config";
import { sql } from "drizzle-orm";

interface HealthCheckResult {
  timestamp: Date;
  status: "healthy" | "warning" | "error";
  checks: {
    database: boolean;
    api: boolean;
    authentication: boolean;
    payments: boolean;
    email: boolean;
  };
  errors: string[];
  warnings: string[];
}

interface SuggestedFix {
  errorType: string;
  suggestion: string;
  timestamp: Date;
}

class ErrorCheckerAgent {
  private lastCheckTime: Date | null = null;
  private lastResult: HealthCheckResult | null = null;
  private fixHistory: SuggestedFix[] = [];
  private checkInterval: number = 5 * 60 * 1000; // 5 minutes
  private intervalHandle: ReturnType<typeof setInterval> | null = null;

  public start(): void {
    console.log("[HealthMonitor] Started. Running real health checks every 5 minutes.");
    void this.runHealthCheck();
    this.intervalHandle = setInterval(() => void this.runHealthCheck(), this.checkInterval);
  }

  public stop(): void {
    if (this.intervalHandle) clearInterval(this.intervalHandle);
  }

  private async runHealthCheck(): Promise<HealthCheckResult> {
    const result: HealthCheckResult = {
      timestamp: new Date(),
      status: "healthy",
      checks: { database: true, api: true, authentication: true, payments: true, email: true },
      errors: [],
      warnings: [],
    };

    try {
      await this.checkDatabase();
    } catch (error) {
      result.checks.database = false;
      result.errors.push(`Database check failed: ${error}`);
      result.status = "error";
    }

    try {
      await this.checkApi();
    } catch (error) {
      result.checks.api = false;
      result.errors.push(`API check failed: ${error}`);
      result.status = "error";
    }

    try {
      this.checkAuthentication();
    } catch (error) {
      result.checks.authentication = false;
      result.errors.push(`Authentication config check failed: ${error}`);
      result.status = "error";
    }

    try {
      await this.checkPayments();
    } catch (error) {
      result.checks.payments = false;
      result.warnings.push(`Payments check warning: ${error}`);
      if (result.status !== "error") result.status = "warning";
    }

    try {
      this.checkEmail();
    } catch (error) {
      result.checks.email = false;
      result.warnings.push(`Email service check warning: ${error}`);
      if (result.status !== "error") result.status = "warning";
    }

    this.lastCheckTime = new Date();
    this.lastResult = result;
    console.log(`[HealthMonitor] Check completed. Status: ${result.status}`);

    if (result.errors.length > 0) {
      await this.suggestFixes(result.errors);
    }

    return result;
  }

  /** Real DB connectivity check — a lightweight query, not a fabricated coin flip. */
  private async checkDatabase(): Promise<void> {
    const db = await getDb();
    if (!db) throw new Error("Database is not configured (DATABASE_URL missing) or connection failed.");
    await db.execute(sql`SELECT 1`);
  }

  /** Real reachability check against this app's own public URL. */
  private async checkApi(): Promise<void> {
    if (!ENV.appUrl) throw new Error("APP_URL is not configured, cannot self-check reachability.");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(ENV.appUrl, { signal: controller.signal });
      if (!response.ok) throw new Error(`APP_URL responded with HTTP ${response.status}`);
    } finally {
      clearTimeout(timeout);
    }
  }

  /** Real config check — JWT_SECRET must exist for sessions to work at all. */
  private checkAuthentication(): void {
    if (!ENV.cookieSecret) {
      throw new Error("JWT_SECRET is not configured — no user can log in until this is set.");
    }
  }

  /** Real check against the payment-config system: is at least one provider enabled AND credentialed? */
  private async checkPayments(): Promise<void> {
    const ready = await getReadyProviders();
    if (ready.length === 0) {
      throw new Error(
        "No payment provider is both enabled and configured with credentials — checkout is currently unavailable to students."
      );
    }
  }

  /** Real SMTP status check, not a fabricated coin flip. */
  private checkEmail(): void {
    const status = smtpService.getStatus();
    if (!status.initialized) {
      throw new Error("SMTP is not configured — verification/reset emails will only be logged, not sent.");
    }
  }

  /**
   * Asks the LLM for a suggested fix for each error and logs it for admin
   * review via getFixHistory()/getStatus(). Never writes to disk, config, or
   * any running process — see the module docstring for why.
   */
  private async suggestFixes(errors: string[]): Promise<void> {
    for (const error of errors) {
      const suggestion = await this.generateFixSuggestion(error);
      this.fixHistory.push({ errorType: error, suggestion, timestamp: new Date() });
      // Keep this bounded so it doesn't grow unboundedly in a long-running process.
      if (this.fixHistory.length > 100) this.fixHistory.shift();
    }
  }

  private async generateFixSuggestion(error: string): Promise<string> {
    try {
      const response = await invokeLLM({
        tier: "cloud", // infrequent, correctness-critical (deployment diagnosis)
        messages: [
          {
            role: "system",
            content:
              "You are an expert DevOps engineer. Provide a concise, specific, actionable fix for the following error in a Codelearnify platform deployment. Do not include disclaimers — just the fix.",
          },
          { role: "user", content: `Error: ${error}` },
        ],
      });

      const content = response.choices?.[0]?.message?.content;
      return typeof content === "string" && content.trim() ? content : "Could not generate a suggestion (LLM call returned empty).";
    } catch (llmError) {
      console.error("[HealthMonitor] Failed to generate fix suggestion:", llmError);
      return `Unable to generate a suggestion right now: ${llmError}`;
    }
  }

  public getFixHistory(): SuggestedFix[] {
    return this.fixHistory;
  }

  public getLastCheckTime(): Date | null {
    return this.lastCheckTime;
  }

  public getLastResult(): HealthCheckResult | null {
    return this.lastResult;
  }
}

export const errorCheckerAgent = new ErrorCheckerAgent();

export function initializeErrorChecker(): void {
  errorCheckerAgent.start();
}

export function getErrorCheckerStatus(): {
  lastCheck: Date | null;
  lastResult: HealthCheckResult | null;
  fixHistory: SuggestedFix[];
} {
  return {
    lastCheck: errorCheckerAgent.getLastCheckTime(),
    lastResult: errorCheckerAgent.getLastResult(),
    fixHistory: errorCheckerAgent.getFixHistory(),
  };
}
