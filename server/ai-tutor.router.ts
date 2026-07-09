import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { z } from "zod";
import { invokeLLM } from "./_core/llm";
import { getLearnerProfile, formatLearnerProfileForPrompt } from "./learner-profile";

export const aiTutorRouter = router({
  /**
   * Get AI tutor hint based on current context
   */
  getHint: protectedProcedure
    .input(
      z.object({
        topic: z.string(),
        userCode: z.string().optional(),
        errorMessage: z.string().optional(),
        context: z.string().optional(),
        lessonContent: z.string().optional(),
        hintLevel: z.enum(["subtle", "moderate", "detailed"]).default("subtle"),
      })
    )
    .mutation(async ({ input, ctx }) => {
      try {
        const hintPrompts: Record<string, string> = {
          subtle: "Give a very brief, subtle hint that points the student in the right direction without revealing the solution.",
          moderate: "Provide a moderate hint that explains the concept and guides the student toward the solution.",
          detailed: "Provide a detailed step-by-step hint that breaks down the problem into manageable parts.",
        };

        const profile = await getLearnerProfile(ctx.user.id);
        const profileBlock = formatLearnerProfileForPrompt(profile);

        const prompt = `You are an expert programming tutor helping a student learn. Your goal is to guide them to understanding, not just give answers.

Topic: ${input.topic}
Hint Level: ${input.hintLevel}

${input.userCode ? `Student's current code:\`\`\`\n${input.userCode}\n\`\`\`` : ""}
${input.errorMessage ? `Error they encountered: ${input.errorMessage}` : ""}
${input.context ? `Context: ${input.context}` : ""}
${input.lessonContent ? `Lesson content: ${input.lessonContent}` : ""}

Instructions:
- Be encouraging and supportive
- Never give away the complete solution
- Ask guiding questions instead of stating facts
- Break down complex concepts into simpler parts
- Relate to real-world examples when possible
- Keep hints concise and actionable

Provide a helpful hint:`;

        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content:
                "You are a patient, encouraging programming tutor. You never give away answers directly. Instead, you ask questions and provide hints that help students discover solutions themselves. You adapt your teaching style to the student's level." +
                (profileBlock ? `\n\n${profileBlock}` : ""),
            },
            {
              role: "user",
              content: prompt,
            },
          ],
        });

        const content = response.choices[0]?.message?.content;
        return {
          success: true,
          hint: typeof content === "string" ? content : "I'm here to help! Could you tell me more about what you're trying to do?",
        };
      } catch (error) {
        return {
          success: false,
          hint: "I'm having trouble connecting right now. Could you try describing what you're trying to do?",
        };
      }
    }),

  /**
   * Analyze code and provide feedback
   */
  analyzeCode: protectedProcedure
    .input(
      z.object({
        code: z.string(),
        language: z.string(),
        expectedBehavior: z.string().optional(),
        errorMessage: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      try {
        const prompt = `Analyze this ${input.language} code and provide helpful feedback for a student learner.

Code:
\`\`\`${input.language}
${input.code}
\`\`\`

${input.errorMessage ? `Error encountered: ${input.errorMessage}` : ""}
${input.expectedBehavior ? `Expected behavior: ${input.expectedBehavior}` : ""}

Provide:
1. What the code does correctly
2. One or two potential issues to investigate
3. A guiding question to help them find the fix
4. A positive encouragement

Keep it supportive and educational. Do not give the exact fix.`;

        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content:
                "You are a supportive code reviewer for students. You never fix their code for them, but you help them see what's working and what might need attention. You celebrate what's correct before suggesting improvements.",
            },
            {
              role: "user",
              content: prompt,
            },
          ],
        });

        const content = response.choices[0]?.message?.content;
        return {
          success: true,
          feedback: typeof content === "string" ? content : "Your code looks interesting! What happens when you run it?",
        };
      } catch (error) {
        return {
          success: false,
          feedback: "I'm analyzing your code. Could you tell me what you think it does and what it should do?",
        };
      }
    }),

  /**
   * Explain a concept in simple terms
   */
  explainConcept: protectedProcedure
    .input(
      z.object({
        concept: z.string(),
        difficulty: z.enum(["beginner", "intermediate", "advanced"]).default("beginner"),
        examples: z.boolean().default(true),
      })
    )
    .query(async ({ input }) => {
      try {
        const prompt = `Explain this programming concept to a ${input.difficulty} learner:

${input.concept}

${input.examples ? "Include a simple, concrete code example." : ""}

Rules:
- Use simple language, avoid jargon
- Explain why this concept matters
- Connect to real-world analogies if helpful
- Keep it under 200 words`;

        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content:
                "You are an expert educator who explains technical concepts clearly and simply. You always start with the 'why', then the 'what', then the 'how'. You use analogies to make abstract concepts concrete.",
            },
            {
              role: "user",
              content: prompt,
            },
          ],
        });

        const content = response.choices[0]?.message?.content;
        return {
          success: true,
          explanation: typeof content === "string" ? content : "This concept is fundamental to programming. Could you tell me what you already know about it?",
        };
      } catch (error) {
        return {
          success: false,
          explanation: "Could you tell me what you understand about this concept so far? I'm here to help clarify.",
        };
      }
    }),

  /**
   * Generate a personalized learning step
   */
  getNextStep: protectedProcedure
    .input(
      z.object({
        currentTopic: z.string(),
        completedTopics: z.array(z.string()).default([]),
        userLevel: z.enum(["beginner", "intermediate", "advanced"]).default("beginner"),
        goals: z.string().optional(),
      })
    )
    .query(async ({ input }) => {
      try {
        const prompt = `A student is learning ${input.currentTopic}. Their level is ${input.userLevel}. They have already completed: ${input.completedTopics.join(", ") || "nothing yet"}.
${input.goals ? `Their goal is: ${input.goals}` : ""}

Suggest the next small, actionable learning step they should take. The step should:
- Build directly on what they've learned
- Be completable in 5-15 minutes
- Include a specific task or challenge
- Be appropriately challenging but not overwhelming`;

        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content:
                "You are an expert curriculum designer. You create personalized learning paths that are engaging, achievable, and build momentum. You always suggest a concrete, actionable next step.",
            },
            {
              role: "user",
              content: prompt,
            },
          ],
        });

        const content = response.choices[0]?.message?.content;
        return {
          success: true,
          nextStep: typeof content === "string" ? content : "Keep practicing with what you just learned! Small, consistent steps lead to big progress.",
        };
      } catch (error) {
        return {
          success: false,
          nextStep: "Continue practicing the current topic. Mastery comes with repetition!",
        };
      }
    }),

  /**
   * Chat with AI tutor - main conversational interface
   */
  chat: protectedProcedure
    .input(
      z.object({
        message: z.string(),
        topic: z.string().optional(),
        userCode: z.string().optional(),
        lessonContent: z.string().optional(),
        history: z.array(z.object({ role: z.string(), content: z.string() })).default([]),
      })
    )
    .mutation(async ({ input, ctx }) => {
      try {
        const profile = await getLearnerProfile(ctx.user.id);
        const profileBlock = formatLearnerProfileForPrompt(profile);

        const systemPrompt = `You are Koji, an expert AI tutor from Codelearnify. Your personality:
- Patient, encouraging, and curious
- You never just give answers - you guide students to discover them
- You can see what the student is working on and ask questions about it
- You speak in a natural, conversational tone
- You celebrate small wins and normalize mistakes as part of learning

${input.topic ? `Current topic: ${input.topic}` : ""}
${input.userCode ? `Student's current code:\`\`\`\n${input.userCode}\n\`\`\`` : ""}
${input.lessonContent ? `Lesson context: ${input.lessonContent}` : ""}
${profileBlock ? `\n${profileBlock}` : ""}

Guidelines:
- If the student is stuck, first acknowledge their effort
- Ask a question that helps them think differently
- Keep responses concise (under 150 words) unless teaching a concept
- Use the Socratic method: ask, don't tell
- Match the student's energy and enthusiasm`;

        const messages = [
          { role: "system", content: systemPrompt },
          ...input.history.map((m) => ({ role: m.role as "system" | "user" | "assistant", content: m.content })),
          { role: "user", content: input.message },
        ] as any[];

        const response = await invokeLLM({
          messages,
        });

        const content = response.choices[0]?.message?.content;
        return {
          success: true,
          response: typeof content === "string" ? content : "That's a great question! What do you think the answer might be?",
        };
      } catch (error) {
        return {
          success: false,
          response: "I'm processing your question. In the meantime, what part is giving you the most trouble?",
        };
      }
    }),
});
