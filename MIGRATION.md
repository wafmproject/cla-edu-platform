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

- **Frontend auth UI**: the client's login/signup pages likely still reference
  the old Manus OAuth redirect flow — they need to point at the new
  `/api/auth/register` and `/api/auth/login` endpoints instead. Not yet audited/fixed.
- **Email verification flow**: `emailVerified` column exists but no verification
  email/route has been built yet.
- **Password reset flow**: not yet built.
- **End-to-end test against a real MySQL + S3 + Anthropic key** hasn't been run
  (sandbox has no persistent DB or credentials) — recommended before going live.
