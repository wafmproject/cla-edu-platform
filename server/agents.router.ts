import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { z } from "zod";
import { listAgents, getAgent } from "./_core/agents-library";
import { invokeLLM } from "./_core/llm";
import { getLearnerProfile, formatLearnerProfileForPrompt } from "./learner-profile";

export const agentsRouter = router({
  /**
   * List all available expert AI agents (254 personas across engineering,
   * marketing, design, finance, sales, and more), grouped by division on
   * the client. Public so the catalog can render before login.
   */
  list: publicProcedure.query(() => listAgents()),

  /**
   * Chat with a specific agent. The agent's persona (markdown body) becomes
   * the system prompt. Uses the same local-Llama/Claude tiering as the rest
   * of the platform (tier: "auto" — cheap by default, cost stays low across
   * 254 possible personas).
   */
  chat: protectedProcedure
    .input(
      z.object({
        agentId: z.string(),
        message: z.string().min(1),
        history: z
          .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string() }))
          .max(20)
          .default([]),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const agent = getAgent(input.agentId);
      if (!agent) {
        return { success: false, response: "Agent not found.", backend: "none" as const };
      }

      try {
        const profile = await getLearnerProfile(ctx.user.id);
        const profileBlock = formatLearnerProfileForPrompt(profile);

        const systemPrompt =
          `${agent.body}\n\n` +
          `You are operating inside Codelearnify, an online learning platform. ` +
          `Stay fully in character as ${agent.name}. Be helpful, specific, and concise.` +
          (profileBlock ? `\n\n${profileBlock}` : "");

        const response = await invokeLLM({
          messages: [
            { role: "system", content: systemPrompt },
            ...input.history.map(h => ({ role: h.role, content: h.content })),
            { role: "user", content: input.message },
          ],
        });

        const content = response.choices[0]?.message?.content;
        return {
          success: true,
          response: typeof content === "string" ? content : "I'm here to help! What would you like to know?",
          backend: response.backend ?? "cloud",
          agentName: agent.name,
        };
      } catch (error) {
        console.error(`[agents.chat] Failed for agent ${input.agentId}:`, error);
        return {
          success: false,
          response: "I'm having trouble responding right now. Please try again in a moment.",
          backend: "none" as const,
        };
      }
    }),
});
