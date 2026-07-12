export const ENV = {
  appId: process.env.VITE_APP_ID ?? "edu-platform",
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  isProduction: process.env.NODE_ENV === "production",
  // Base URL used to build links in emails (password reset, verification).
  appUrl: process.env.APP_URL ?? "http://localhost:3000",
  // Direct Anthropic API (replaces the former Manus "forge" LLM proxy)
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? "",
  anthropicModel: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5",
  // Self-hosted Llama via Ollama — used as the default/cheap tier for
  // high-volume conversational AI (tutor hints, chat, explanations) to keep
  // Anthropic API spend down. Falls back to Claude automatically if
  // unreachable or disabled. See MIGRATION.md for setup on your VPS.
  localLlmEnabled: process.env.LOCAL_LLM_ENABLED !== "false",
  ollamaBaseUrl: process.env.OLLAMA_BASE_URL ?? "http://localhost:11434",
  ollamaModel: process.env.OLLAMA_MODEL ?? "llama3.1:8b",
  ollamaTimeoutMs: Number(process.env.OLLAMA_TIMEOUT_MS ?? 12000),
  // Fish Audio text-to-speech (natural voice narration for lessons).
  // Get a key at fish.audio/app/api-keys. Leave unset to fall back to the
  // browser's built-in speechSynthesis on the client.
  fishAudioApiKey: process.env.FISH_AUDIO_API_KEY ?? "",
  fishAudioModel: process.env.FISH_AUDIO_MODEL ?? "s2.1-pro-free",
  // Payment providers — a super_admin can enable/disable each independently
  // via paymentProviderConfig (DB). These env vars hold the actual secrets;
  // the DB only tracks on/off + default. A provider only actually works if
  // BOTH enabled in the DB AND has real credentials here.
  stripeSecretKey: process.env.STRIPE_SECRET_KEY ?? "",
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? "",
  paypalClientId: process.env.PAYPAL_CLIENT_ID ?? "",
  paypalClientSecret: process.env.PAYPAL_CLIENT_SECRET ?? "",
  paypalMode: (process.env.PAYPAL_MODE ?? "sandbox") as "sandbox" | "live",
  paddleApiKey: process.env.PADDLE_API_KEY ?? "",
  paddleEnvironment: (process.env.PADDLE_ENVIRONMENT ?? "sandbox") as "sandbox" | "production",
  // Direct S3 / S3-compatible storage (replaces the former manus-storage proxy)
  s3Bucket: process.env.S3_BUCKET ?? "",
  s3Region: process.env.S3_REGION ?? "auto",
  s3Endpoint: process.env.S3_ENDPOINT ?? "",
  s3AccessKeyId: process.env.S3_ACCESS_KEY_ID ?? "",
  s3SecretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "",
};
