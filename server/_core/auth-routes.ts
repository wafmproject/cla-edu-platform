/**
 * Standalone email/password auth routes (replaces the former Manus OAuth callback).
 * POST /api/auth/register  { email, password, name? }
 * POST /api/auth/login     { email, password }
 * POST /api/auth/logout
 * GET  /api/auth/me
 */
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import * as db from "../db";
import { getSessionCookieOptions } from "./cookies";
import { sdk } from "./sdk";

function isValidEmail(email: unknown): email is string {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function registerAuthRoutes(app: any) {
  app.post("/api/auth/register", async (req: any, res: any) => {
    const { email, password, name } = req.body ?? {};

    if (!isValidEmail(email)) {
      res.status(400).json({ error: "A valid email is required" });
      return;
    }
    if (typeof password !== "string" || password.length < 8) {
      res.status(400).json({ error: "Password must be at least 8 characters" });
      return;
    }

    try {
      const { sessionToken, user } = await sdk.registerWithPassword({
        email,
        password,
        name: typeof name === "string" ? name : undefined,
      });

      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });
      res.json({ user: { id: user.id, name: user.name, email: user.email } });
    } catch (error: any) {
      console.error("[Auth] Register failed", error);
      res.status(error?.status ?? 400).json({ error: error?.message ?? "Registration failed" });
    }
  });

  app.post("/api/auth/login", async (req: any, res: any) => {
    const { email, password } = req.body ?? {};

    if (!isValidEmail(email) || typeof password !== "string") {
      res.status(400).json({ error: "Email and password are required" });
      return;
    }

    try {
      const { sessionToken, user } = await sdk.loginWithPassword({ email, password });
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });
      res.json({ user: { id: user.id, name: user.name, email: user.email } });
    } catch (error: any) {
      res.status(error?.status ?? 401).json({ error: error?.message ?? "Invalid email or password" });
    }
  });

  app.post("/api/auth/logout", async (req: any, res: any) => {
    const cookieOptions = getSessionCookieOptions(req);
    res.clearCookie(COOKIE_NAME, cookieOptions);
    res.json({ ok: true });
  });

  app.get("/api/auth/me", async (req: any, res: any) => {
    try {
      const user = await sdk.authenticateRequest(req);
      res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
    } catch {
      res.status(401).json({ user: null });
    }
  });
}
