/**
 * Text-to-speech via Fish Audio (fish.audio) — used for natural-sounding
 * lesson narration (VoiceLesson.tsx), replacing/augmenting the browser's
 * built-in speechSynthesis, which sounds robotic and varies wildly by
 * browser/OS.
 *
 * The API key stays server-side; the client calls our own /api/tts/speak
 * endpoint (see tts-routes.ts) rather than talking to Fish Audio directly.
 */
import { ENV } from "./env";

export type SynthesizeOptions = {
  /** 0.5–2.0, default 1 */
  speed?: number;
  /** 0.5–2.0, default 1 */
  pitch?: number;
  /** Optional Fish Audio voice model id (reference_id). Omit for the default voice. */
  referenceId?: string;
  format?: "mp3" | "wav" | "opus" | "pcm";
};

export type SynthesizeResult = {
  audio: Buffer;
  contentType: string;
};

const FORMAT_CONTENT_TYPES: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  opus: "audio/opus",
  pcm: "audio/pcm",
};

const MAX_TEXT_LENGTH = 5000; // guards against runaway cost from huge inputs

export async function synthesizeSpeech(
  text: string,
  options: SynthesizeOptions = {}
): Promise<SynthesizeResult> {
  if (!ENV.fishAudioApiKey) {
    throw new Error(
      "FISH_AUDIO_API_KEY is not configured. Set it in your environment to enable server-side voice narration (the client will fall back to browser speech synthesis)."
    );
  }

  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error("Text is required for speech synthesis.");
  }
  if (trimmed.length > MAX_TEXT_LENGTH) {
    throw new Error(`Text is too long for a single request (max ${MAX_TEXT_LENGTH} characters).`);
  }

  const format = options.format ?? "mp3";

  const body: Record<string, unknown> = {
    text: trimmed,
    format,
    speed: Math.min(2, Math.max(0.5, options.speed ?? 1)),
    pitch: Math.min(2, Math.max(0.5, options.pitch ?? 1)),
  };
  if (options.referenceId) body.reference_id = options.referenceId;

  const response = await fetch("https://api.fish.audio/v1/tts", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${ENV.fishAudioApiKey}`,
      // s2.1-pro-free: Fish Audio's current-gen model, free under their Fair
      // Use policy. Set FISH_AUDIO_MODEL=s2.1-pro (paid) if you need
      // production TTFA/DPA guarantees at scale.
      model: ENV.fishAudioModel,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(`Fish Audio TTS failed: ${response.status} ${response.statusText} – ${errorText.slice(0, 300)}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return {
    audio: Buffer.from(arrayBuffer),
    contentType: FORMAT_CONTENT_TYPES[format] ?? "audio/mpeg",
  };
}

/**
 * Synthesizes speech and persists it to storage (S3/R2/etc via storage.ts),
 * returning a URL rather than the raw bytes. Use this for content that will
 * be replayed many times (lesson narration) so you only pay Fish Audio once
 * per piece of content instead of on every playback — if `storageKey` is a
 * stable, deterministic key (not randomly generated per-call) and audio
 * already exists there, this skips the Fish Audio call entirely and reuses it.
 */
export async function synthesizeSpeechAndStore(
  text: string,
  storageKey: string,
  options: SynthesizeOptions = {}
): Promise<{ url: string; key: string; contentType: string; cached: boolean }> {
  const { storagePut, storageExists } = await import("../storage");

  const alreadyExists = await storageExists(storageKey).catch(() => false);
  if (alreadyExists) {
    return {
      url: `/storage/${storageKey.replace(/^\/+/, "")}`,
      key: storageKey,
      contentType: FORMAT_CONTENT_TYPES[options.format ?? "mp3"] ?? "audio/mpeg",
      cached: true,
    };
  }

  const { audio, contentType } = await synthesizeSpeech(text, options);
  const { url, key } = await storagePut(storageKey, audio, contentType, { deterministic: true });
  return { url, key, contentType, cached: false };
}
