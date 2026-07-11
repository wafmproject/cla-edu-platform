import { publicProcedure, protectedProcedure, rateLimitedProcedure, router } from "./_core/trpc";
import { synthesizeSpeech, synthesizeSpeechAndStore } from "./_core/tts";
import { z } from "zod";
import { randomUUID } from "crypto";

const speechInput = z.object({
  text: z.string().min(1).max(5000),
  referenceId: z.string().optional(),
  format: z.enum(["mp3", "wav", "pcm"]).default("mp3"),
  speed: z.number().min(0.5).max(2.0).default(1.0),
  pitch: z.number().min(0.5).max(2.0).default(1.0),
});

export const ttsRouter = router({
  /**
   * One-off speech generation, returned as a base64 data URL for immediate
   * playback. Costs a Fish Audio call every time — fine for short, one-time
   * text (tutor replies, chat), but use generateLessonAudio for anything
   * replayed repeatedly (it's cached in storage instead).
   */
  generate: rateLimitedProcedure.input(speechInput).mutation(async ({ input }) => {
    const { audio, contentType } = await synthesizeSpeech(input.text, input);
    return {
      audioData: `data:${contentType};base64,${audio.toString("base64")}`,
      format: input.format,
      size: audio.length,
    };
  }),

  /**
   * Generate speech and persist it to storage, returning a reusable URL.
   */
  generateAndStore: protectedProcedure
    .input(speechInput.extend({ storageKey: z.string().optional() }))
    .mutation(async ({ input, ctx }) => {
      const key = input.storageKey || `tts/${ctx.user.id}/${randomUUID()}.${input.format}`;
      const { url, cached } = await synthesizeSpeechAndStore(input.text, key, input);
      return { url, key, format: input.format, cached };
    }),

  /**
   * Generate (or reuse) narration for a specific lesson section. Since
   * lesson content doesn't change per-student, this is keyed by lessonId +
   * section so the same audio is served from storage instead of
   * re-synthesizing on every playback across every student.
   */
  generateLessonAudio: protectedProcedure
    .input(
      z.object({
        lessonId: z.number(),
        content: z.string().min(1).max(5000),
        sectionTitle: z.string().optional(),
        format: z.enum(["mp3", "wav"]).default("mp3"),
      })
    )
    .mutation(async ({ input }) => {
      const safeTitle = input.sectionTitle?.replace(/[^a-z0-9]/gi, "-").toLowerCase() || "content";
      // Deterministic key (no random suffix) so repeated calls for the same
      // lesson section reuse the same stored file rather than duplicating it.
      const key = `lessons/${input.lessonId}/${safeTitle}.${input.format}`;
      const { url, cached } = await synthesizeSpeechAndStore(input.content, key, {
        format: input.format,
        speed: 1,
        pitch: 1,
      });
      return { url, key, lessonId: input.lessonId, sectionTitle: input.sectionTitle, cached };
    }),
});
