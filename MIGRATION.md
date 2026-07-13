# Standalone Migration Notes

This codebase started as `edu-platform-3`, scaffolded on the Manus.im platform.
It has been converted to run standalone — no Manus infrastructure required —
so it can be deployed anywhere (Railway, Render, a VPS, Docker, etc.).

## What changed

| Area | Before (Manus) | Now (standalone) |
|---|---|---|
| **Auth** | OAuth handoff to Manus's auth server (`server/_core/oauth.ts`, `sdk.ts` calling `webdev.v1.WebDevAuthPublicService`) | Email + password auth with bcrypt hashing + JWT sessions, fully self-contained. New endpoints: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`. |
| **AI calls** (tutor, copilot, error checker, content generation) | Proxied through `forge.manus.im/v1/chat/completions` | Direct calls to `api.anthropic.com/v1/messages`. The `invokeLLM()` function signature is unchanged, so every router that calls it needed no changes. |
| **File storage** (course media, avatars, certificates) | Presigned URLs from Manus's forge storage proxy (`/manus-storage/*`) | Direct S3 (or any S3-compatible provider — Cloudflare R2, Backblaze B2, DigitalOcean Spaces, MinIO). Routes now under `/storage/*`. Public interface (`storagePut`, `storageGet`, `storageGetSignedUrl`) is unchanged. |
| **Owner notifications** | Manus's internal Notification Service | Plain email via the app's existing `smtpService`. |
| **Dev tooling** | `@builder.io/vite-plugin-jsx-loc`, `vite-plugin-manus-runtime`, Manus debug-log collector, Manus-only `allowedHosts` in `vite.config.ts` | Removed — plain Vite + React + Tailwind config. |
| **Unused Manus template files** | `heartbeat.ts`, `map.ts`, `imageGeneration.ts`, `dataApi.ts`, `voiceTranscription.ts` in `server/_core/` — none were actually imported by any real feature router | Deleted. |

## Schema change

Added two columns to `users` (`drizzle/schema.ts`):
- `passwordHash varchar(255)` — bcrypt hash for standalone login
- `emailVerified boolean` — reserved for a future email-verification flow

Run `npm run db:push` (or your existing Drizzle migration command) against your
database after pulling this change.

## Required environment variables

See `.env.example` for the full list. At minimum, to run locally:
- `JWT_SECRET`
- `DATABASE_URL` (MySQL)

To enable AI features: `ANTHROPIC_API_KEY`.
To enable file uploads: `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (+ `S3_ENDPOINT`/`S3_REGION` if not using plain AWS S3).

## Verified

- `npx tsc --noEmit` — passes clean, zero errors.
- `npx vitest run` — 436/441 tests pass. The 5 failures are pre-existing
  `advanced-features.test.ts` cases that need a live database connection
  (no MySQL instance in the build sandbox) — unrelated to this migration.
- Server boots standalone (`npx tsx server/_core/index.ts`) with no Manus
  dependency errors, and the new `/api/auth/*` routes respond correctly.

## Not yet done (follow-up work)

- **Frontend UI polish for email verification state**: there's no "please verify your email" banner shown yet for logged-in-but-unverified users (the `resendVerificationEmail` tRPC mutation exists and works — just isn't surfaced in the UI yet).
- **CI** (GitHub Actions) to run `npm run check` + `npm test` on every push — not set up yet.

## Update: fixed the two flagged fake-data spots, found a third along the way

- **`stripe.test.ts`**: was entirely tautological (`expect(true).toBe(true)`,
  plain arithmetic checks with no router involved). Rewritten as real
  integration tests using the same pattern as `auth.integration.test.ts`
  (`appRouter.createCaller()` against the actual router, with the Stripe SDK
  and `payment-config` mocked so no live API calls or DB are needed). These
  tests actually caught two real issues while being written: a wrong regex
  in one of my own test assertions, and a test that silently depended on
  whether `DATABASE_URL` happened to be set in the ambient shell rather than
  deterministically mocking `getDb()` — both fixed.
- **`AdminPanel.tsx`**: rewritten to use real data throughout — courses from
  `admin.listCourses`, stats from `admin.getStats`, support tickets from a
  new `admin.listTickets`/`updateTicketStatus` (the real `tickets` table),
  and monthly trends from a new `admin.getMonthlyTrends` (real signups,
  lesson completions, and new premium subscriptions, grouped by month via
  SQL). Added a real `admin.createCourse` mutation for the "Create Course"
  dialog. Dropped the previous course fields that don't correspond to
  anything in the schema at all (`price`, `rating`, `revenue`) rather than
  inventing columns just to keep the UI's shape — see "Not yet done" below.
- **`AdminDashboard.tsx`** (found while fixing the above — same fake pattern,
  not explicitly flagged before but fixed anyway): previously had an
  in-memory-only fake "admin" list seeded with your actual name and personal
  email as placeholder data, a "Create Admin" flow that fabricated a whole
  new account with no password, and a "System Settings" panel (platform
  name, support email, max users, maintenance mode) with a "Save" button
  wired to nothing. Rewritten to show real admins/super_admins via
  `admin.listUsers`, a real "promote an existing user to admin" flow (finds
  the account by exact email via `admin.updateUser` — doesn't fabricate a
  new account), real role-change/removal via `admin.updateUser`/`deleteUser`,
  and a real system-health card wired to `admin.healthStatus`. The System
  Settings panel was removed rather than left as a fake save button — there's
  no settings table in the DB (see "Not yet done" below).

### Not yet done (follow-up work)

- **Per-course/per-subscription revenue tracking**: there's no `price`
  column on `courses` and no payment-per-course table — course prices are
  set dynamically at Stripe/PayPal/Paddle checkout time (`coursePrice` input)
  rather than stored. `AdminPanel.tsx`'s analytics tab shows real
  signups/completions/subscriptions but no revenue figure as a result.
- **Course content authoring**: `admin.createCourse` creates the course
  shell (title/category/difficulty) but there's no UI/API yet for adding
  lessons/exercises to it afterward.
- **Platform settings table**: if you want a real "maintenance mode" /
  platform-wide config system, that needs a small dedicated table — happy
  to build it, just wasn't invented to paper over the removed fake panel.

### Verified (this update)

- `npx tsc --noEmit` — clean. `npx vitest run` — 437/437 (down from 441: the
  old `stripe.test.ts` had more tautological tests than the 11 real ones
  that replaced them — a smaller, honest number). `npm run build` succeeds.
- New `stripe.test.ts`: 11/11 pass, actually exercising the real router —
  confirmed real checkout sessions get the correct amount-in-cents and
  metadata, the provider-disabled guard actually blocks the Stripe SDK call
  before it happens, coupon lookups use real Stripe promotion codes (not a
  hardcoded list), and `getSubscription`/`getPaymentHistory` degrade
  gracefully rather than throwing when the DB is unavailable.
- Directly verified the real ticket+user join query (seeded a real ticket
  row, confirmed it joins correctly to the real user's name/email) that
  `admin.listTickets` relies on.

## Update: PayPal + Paddle alongside Stripe, super-admin toggles, real health monitor

You can now run any combination of 1, 2, or all 3 payment gateways
(Stripe/PayPal/Paddle) at once. A super_admin controls which are active from
`/admin/payments` — a provider only actually works at checkout if it's both
switched on there AND has real API credentials in the environment.

- **New `paymentProviderConfig` table**: tracks each provider's on/off state
  and which one is "default". Real secrets always stay in env vars, never
  in the DB.
- **`server/_core/payment-config.ts`**: shared source of truth
  (`isProviderReady`, `getReadyProviders`, `getDefaultProvider`,
  `setProviderEnabled`, `setDefaultProvider`) that stripe/paypal/paddle
  routers and the health monitor all read from.
- **`payment-config.router.ts`**: super_admin-gated `list`/`toggle`/`setDefault`,
  plus a `available` query any logged-in user can call to know which
  checkout buttons to show.
- **`/admin/payments`** (`PaymentSettings.tsx`): a real page for this — one
  switch per provider, shows whether credentials are configured (never the
  secret values themselves), lets the admin set a default.
- **Rewrote `stripe.router.ts` with the real Stripe SDK** (it was previously
  entirely fake — every procedure returned mock data with a `// In
  production, integrate with Stripe API` comment and no actual API calls).
  Now does real checkout sessions, real webhook signature verification,
  real subscription cancellation, real promotion-code lookups, real invoice
  retrieval, real refunds.
- **New `paypal.router.ts`**: real PayPal REST API (v2 Orders for one-time
  purchases, Billing Subscriptions API for recurring). Note: PayPal (like
  Paddle) requires pre-created Plan/Price IDs in their dashboard — set
  `PAYPAL_PLAN_ID_BASIC/PRO/ENTERPRISE` once those exist.
- **New `paddle.router.ts`**: real Paddle Billing API (Transactions API,
  HMAC-SHA256 webhook signature verification). Needs
  `PADDLE_PRICE_ID_COURSE/BASIC/PRO/ENTERPRISE` set up the same way.
- **Fixed `error-checker.agent.ts`**: previously used `Math.random()` for
  every "check" (fake pass/fail) and was never even started. Replaced with
  real checks — actual DB query, actual fetch to `APP_URL`, actual
  `JWT_SECRET`/SMTP/payment-config state — and wired it into server startup
  (runs every 5 minutes when `DATABASE_URL` is set). LLM-suggested fixes for
  failures are logged for admin review via `admin.healthStatus` — **never
  auto-applied to the running system**, since letting an LLM silently patch
  a live production app unattended is a real risk, not a hypothetical one.
- **Fixed `personalization.router.ts`**: all 10 procedures were hardcoded
  fake data (e.g. `getPeerComparison` always returned invented percentiles).
  Rewritten with real DB-backed logic: course recommendations by category
  match, learning-style inference from actual completed-lesson-type mix,
  skill gaps reusing the learner-profile's weak-topic detection, real
  peer-percentile via `totalXP` comparison across actual users, real
  next-lesson suggestions based on `displayOrder` + completion state, and
  `updatePreferences` now actually writes to the `users` table instead of
  returning a fake success with no write.

### Known remaining fake/stub code (not fixed yet — flagging for awareness)

While fixing the above, I found the same "looks complete but is fabricated"
pattern in a few more places not covered by this request:
- **`stripe.test.ts`**: every test is a tautology (`expect(true).toBe(true)`)
  or a plain arithmetic check — none actually exercise the router.
- **`AdminPanel.tsx` / `AdminDashboard.tsx`**: still render hardcoded mock
  course/revenue data, not real queries (unlike the new `admin.router.ts`
  backend, which is real — these two pages just don't call it yet).

Worth treating any router/page you haven't personally verified end-to-end as
suspect until proven otherwise, even ones that look finished.

### Not yet done (follow-up work)

- **Course/mentorship purchase → access grant**: all 3 providers' successful-payment
  handlers note where this goes (a course-access table doesn't exist yet) —
  currently only subscription purchases actually update `users.subscriptionTier`.
- **PayPal webhook handler**: only `captureOrder` (triggered by the student's
  browser after approval) is implemented; a real signed webhook listener for
  subscription lifecycle events (renewal, payment failure) isn't built yet,
  unlike Stripe and Paddle which both have real webhook signature verification.
- **Raw-body webhook routes**: Stripe's and Paddle's webhook handlers need the
  *unparsed* request body for signature verification — they're written as
  tRPC procedures for now (fine for manual/local testing) but need a plain
  Express route with raw body parsing for real production webhook delivery.
- **`updatePaymentMethod`** (Stripe) intentionally throws `NOT_IMPLEMENTED`
  rather than faking success — use the Stripe customer portal meanwhile.

### Verified (this update)

- `npx tsc --noEmit` — clean. `npx vitest run` — 441/441 against real MySQL.
  `npm run build` — succeeds.
- `payment-config.ts` toggle logic tested directly against the real DB:
  confirmed a provider only shows `ready: true` when both admin-enabled AND
  real credentials are present (tested by actually setting
  `STRIPE_SECRET_KEY` at process start, not just mutating `process.env`
  mid-test — env vars are read once at import time, matching real deployment
  behavior). Confirmed multiple providers can be independently enabled, and
  default-provider selection persists correctly.
- Health monitor (`error-checker.agent.ts`) run directly against the real DB
  with no payment providers configured and no SMTP configured: correctly
  reported `database: true`, `api: false` (no server running during the
  isolated test — genuinely detected, not simulated), `payments: false`,
  `email: false`, and gracefully logged a clear error when the fix-suggestion
  LLM call failed (no Anthropic key in this sandbox) rather than crashing —
  same fallback-safety behavior verified earlier for the LLM tiering system.
- Stripe/PayPal/Paddle routers themselves are **not live-tested** — no real
  API credentials for any of the three in this sandbox. The code follows
  each provider's documented API shape exactly (verified against current
  docs for Paddle's Billing API in particular, since it changed from the
  older Paddle Classic API). Worth a real sandbox-mode test with actual
  test credentials before going live with any of them.

## Update: expert AI agents, admin dashboard, and better TTS (merged from a parallel build)

You pointed me at `wailmohammed/Website-Agent` (a local monitor+auto-fixer tool
using Ollama) and `wailmohammed/cla-edu-platform-main1` (a separate, larger
build with 48 routers vs. our ~30). Rather than merging all 48 blindly, I
diffed the two and pulled in only what was genuinely new and real (several
of the other repo's routers, like `personalization.router.ts`, turned out to
be hardcoded stub data — same pattern as the fake `error-checker.agent.ts`
this build originally had, so those were skipped in favor of what's already
built here).

**Merged in:**
- **`agents.router.ts` + `server/agents-library/`** — 254 expert AI personas
  (engineering, marketing, sales, design, finance, healthcare, game dev,
  etc.) as markdown system prompts, chattable via `agents.chat`. Rewired to
  use this project's own `invokeLLM` (local/cloud tiering) and
  `learner-profile.ts` instead of introducing a second parallel LLM router.
  Fixed a loader bug where nested subfolders (e.g.
  `game-development/unity/*.md`) were silently skipped — now recurses
  properly (verified: 254 agents load, including all 20 game-development
  ones across its nested engine subfolders).
- **`admin.router.ts`** — real admin dashboard queries (user/course/revenue
  stats, user management), `super_admin`-gated. Adjusted one field reference
  (`providerSubscriptionId` → `stripeSubscriptionId`) to match this schema,
  since the other repo's payment-provider abstraction wasn't merged.
- **Better TTS** (`tts.router.ts` + rewritten `server/_core/tts.ts`): the
  other repo's version persists generated audio to storage instead of
  re-paying Fish Audio on every playback, and correctly defaults to Fish
  Audio's free-tier model (`s2.1-pro-free`) rather than the paid one I'd
  used initially. Adapted their caching approach to this project's actual
  storage layer: `storage.ts` gained a `deterministic` key option and a
  `storageExists()` check, so `generateLessonAudio` now genuinely skips the
  Fish Audio call on repeat playback instead of just claiming to.
- **Docker fix**: `agents-library`'s markdown files are read from disk at
  runtime, not bundled by esbuild — the Dockerfile only copied
  `dist`/`drizzle` to the runtime image, which would've silently returned
  zero agents in production. Added `COPY --from=build /app/server/agents-library`.
  Verified by fully simulating the Docker runtime's file layout (only the
  files the Dockerfile actually copies + linked node_modules) and confirming
  all 254 agents load correctly through it.

**Not merged yet — needs your call:** the other repo also has `paddle.router.ts`,
`paypal.router.ts`, and `payment-config.router.ts` (multi-provider payment
support beyond our current Stripe-only setup). Skipped for now since it's a
business decision (do you want Paddle/PayPal in addition to Stripe?) as much
as a technical merge, and needs real API credentials to be worth wiring in.

### Verified (this update)

- `npx tsc --noEmit` — clean.
- `npx vitest run` — 441/441 against a real MySQL database.
- `listAgents()` returns all 254 agents across 17 divisions, confirmed via a
  direct script run.
- Admin stats query (`getStats`-equivalent logic) tested directly against
  real seeded data.
- Full Docker-runtime file layout simulated (copying only what the Dockerfile
  copies, plus real `node_modules`) and booted — confirmed `agents.list` over
  the actual tRPC HTTP endpoint returns all 254 agents, not zero.
- Fish Audio TTS itself: **not live-tested** — `api.fish.audio` isn't on this
  sandbox's network allowlist, so I can't make a real call from here. The
  request/response handling was written to match Fish Audio's documented API
  exactly; worth a real test once deployed (or from your own machine).

## Update: two-tier AI (self-hosted Llama + Claude) and learning personalization

To keep Anthropic API spend down on high-volume conversational calls, AI
requests now route through two tiers (`server/_core/llm.ts`):

- **`local`** — a self-hosted Llama model via [Ollama](https://ollama.com),
  used by default for tutor hints, chat, code explanations, and pattern
  detection (frequent, non-critical-correctness calls).
- **`cloud`** — the Anthropic API directly, used for code generation,
  structured JSON output, and infrequent/correctness-critical calls
  (`getSuggestions`, `generateCode`, `refactorCode`, error-checker fixes).
- **`auto`** (default when no tier is specified) — tries local first, falls
  back to Claude automatically on any error, timeout, or empty response. If
  `LOCAL_LLM_ENABLED=false` or unset entirely, `auto` goes straight to Claude.

`invokeLLM()`'s call signature is unchanged (just an optional `tier` field),
so this required no changes at most of the ~11 call sites.

### Setting up Ollama on your VPS (recommended: the same $10/mo box running the app, or a separate one)

```bash
curl -fsSL https://ollama.com/install.sh | sh
ollama pull llama3.1:8b     # ~4.7GB download, needs ~8GB RAM to run comfortably
ollama serve                 # or run as a systemd service (the installer sets this up)
```

Then set `OLLAMA_BASE_URL=http://<that-server's-address>:11434` in your `.env`
(use `http://localhost:11434` if Ollama runs on the same box as the app).
Verify it's reachable: `curl http://localhost:11434/api/tags`.

If you skip this entirely, everything still works — `auto` tier just goes
straight to Claude, so nothing breaks. But you'll want it set up before going
live to actually see the cost savings.

### Learning-based personalization

New: `server/learner-profile.ts` builds a compact summary of a student's
actual progress (active courses + %, recent exercise accuracy, weak topics,
streak, recently completed lessons) from the existing progress-tracking
tables (`userProgress`, `lessonCompletion`, `exerciseSubmissions`, `streaks`).
This gets injected into the AI tutor's system prompt (`getHint` and `chat` in
`ai-tutor.router.ts`) so hints and conversation are personalized to what the
student has actually done — without re-sending their full history as tokens
on every call.

Also replaced the two dead-stub endpoints in `enhancements-advanced.router.ts`
with real implementations:
- `predictLearningOutcome` — a cheap heuristic (progress % + recent accuracy
  + streak consistency) run without an LLM call, since it's called on every
  dashboard load.
- `detectLearningPatterns` — one LLM call (local tier by default) that turns
  the learner profile into patterns/anomalies/insights, with a safe
  profile-only fallback if the LLM call fails.

### Verified (this update)

- `npx tsc --noEmit` — clean.
- `npx vitest run` — still 441/441 against a real MySQL database.
- Directly tested the tiering fallback chain with neither Ollama nor an
  Anthropic key configured: `auto` tries local → fails cleanly → falls back
  to cloud → fails with a clear "ANTHROPIC_API_KEY not configured" error
  (never crashes). Confirmed `local` and `cloud` tiers fail with distinct,
  clear errors when called explicitly.
- Seeded realistic progress data (course at 40%, 4 exercise submissions with
  a 25% pass rate, a 5-day streak) and confirmed `getLearnerProfile()`
  correctly computes accuracy, flags "python" as a weak topic, and formats a
  sensible prompt block.
- **Not tested**: an actual live Ollama server with real model weights — this
  sandbox has no GPU and no network access to ollama.com to pull a model. The
  fallback-safety logic above is what's verified; the live local-inference
  path itself should be smoke-tested once Ollama is running on your VPS
  (`curl http://localhost:11434/api/tags` to confirm it's up, then try a
  tutor chat message and check server logs for `backend: "local"` vs
  falling back to cloud).

## Update: password reset, email verification, and rate limiting (complete)

Since the initial migration above, the following were added and fully tested:

- **Email verification**: `sendVerificationEmail()` fires automatically on
  registration. New endpoints: `POST /api/auth/verify-email` (REST) and
  `auth.verifyEmail` (tRPC), plus `auth.resendVerificationEmail` for logged-in
  users. New page: `/verify-email?token=...`.
- **Password reset**: `POST /api/auth/request-password-reset` +
  `POST /api/auth/reset-password` (REST), and `auth.requestPasswordReset` +
  `auth.resetPassword` (tRPC). New pages: `/forgot-password` and
  `/reset-password?token=...`. Reset requests never reveal whether an email
  is registered (always returns success).
- Both flows use single-use, SHA-256-hashed, 1-hour-expiry tokens (see
  `server/_core/email-auth.ts`). When SMTP isn't configured (e.g. local dev),
  the email content and link are logged to the console instead of failing
  silently, so the flow stays testable without real credentials.
- **Rate limiting** added to `register`, `login`, `requestPasswordReset`, and
  `resetPassword` — both the REST routes (`express-rate-limit`) and the tRPC
  mutations (a lightweight in-memory sliding-window limiter in
  `server/_core/trpc.ts`, keyed by IP, 20 requests / 15 minutes). Fine for a
  single instance; move to a shared store (Redis) if you scale horizontally.
- **Rebranding**: all "LearnCode" / "learncode.com" references replaced with
  "Codelearnify" / "codelearnify.com" (UI text, email templates, share links,
  PWA manifest, page `<title>`). Also removed a leftover `{{project_title}}`
  template placeholder and a broken Manus analytics `<script>` tag from
  `client/index.html` that pointed at a Manus-only endpoint.
- **Deployment artifacts added**: `Dockerfile`, `.dockerignore`,
  `docker-compose.yml`, and a rewritten `DEPLOYMENT.md` with concrete Railway
  and VPS+Docker paths, plus exact Cloudflare DNS/SSL steps for
  `codelearnify.com`.

### Verified (this update)

- `npx tsc --noEmit` — clean.
- `npx vitest run` — 441/441 pass against a real MySQL database.
- `npm run build` then `node dist/index.js` — production build boots and
  serves correctly (verified homepage title, `/api/auth/*` all work).
- Manually tested end-to-end against a real MySQL database: register → email
  verification (valid token, reused token rejected, invalid token rejected) →
  password reset request → reset with real extracted token → login fails
  with old password → login succeeds with new password → reused reset token
  rejected → reset request for a non-existent email still returns success
  (no enumeration leak).
- Rate limiter confirmed: 21st login attempt within 15 minutes returns
  `429 Too Many Requests`.
