import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { z } from "zod";
import { invokeLLM } from "./_core/llm";

export const copilotRouter = router({
  /**
   * Get code suggestions based on context
   */
  getSuggestions: protectedProcedure
    .input(
      z.object({
        code: z.string(),
        language: z.string(),
        context: z.string().optional(),
        cursorPosition: z.number().optional(),
      })
    )
    .mutation(async ({ input }) => {
      try {
        const prompt = `You are an expert code assistant. Analyze the following ${input.language} code and provide intelligent code suggestions for completion and improvement.

Current code:
\`\`\`${input.language}
${input.code}
\`\`\`

${input.context ? `Context: ${input.context}` : ""}

Provide:
1. Code completion suggestions (next 2-3 lines)
2. Optimization suggestions
3. Best practices recommendations
4. Potential bugs or issues

Format as JSON with keys: completions, optimizations, bestPractices, potentialIssues`;

        const response = await invokeLLM({
          tier: "cloud", // structured JSON output: needs reliable parsing
          messages: [
            {
              role: "system",
              content:
                "You are a helpful code assistant that provides intelligent code suggestions and improvements.",
            },
            {
              role: "user",
              content: prompt,
            },
          ],
        });

        const responseContent = response.choices[0]?.message?.content || "No suggestions available";
        const content = typeof responseContent === "string" ? responseContent : "No suggestions available";

        // Parse the response
        let suggestions: any = {
          completions: [],
          optimizations: [],
          bestPractices: [],
          potentialIssues: [],
        };

        try {
          const parsed = JSON.parse(content);
          suggestions = parsed || suggestions;
        } catch {
          // If parsing fails, return the raw content as a single suggestion
          suggestions = {
            completions: [content],
            optimizations: [],
            bestPractices: [],
            potentialIssues: [],
          };
        }

        return {
          success: true,
          suggestions,
        };
      } catch (error) {
        return {
          success: false,
          error: "Failed to generate suggestions",
          suggestions: {
            completions: [],
            optimizations: [],
            bestPractices: [],
            potentialIssues: [],
          },
        };
      }
    }),

  /**
   * Analyze code for issues and improvements
   */
  analyzeCode: protectedProcedure
    .input(
      z.object({
        code: z.string(),
        language: z.string(),
      })
    )
    .mutation(async ({ input }) => {
      try {
        const prompt = `Analyze this ${input.language} code for:
1. Performance issues
2. Security vulnerabilities
3. Code quality improvements
4. Best practices violations

Code:
\`\`\`${input.language}
${input.code}
\`\`\`

Provide detailed analysis with severity levels (high/medium/low).`;

        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content:
                "You are an expert code reviewer. Provide detailed analysis of code quality, performance, and security.",
            },
            {
              role: "user",
              content: prompt,
            },
          ],
        });

        const analysisContent = response.choices[0]?.message?.content || "";
        const analysis = typeof analysisContent === "string" ? analysisContent : "";

        return {
          success: true,
          analysis,
        };
      } catch (error) {
        return {
          success: false,
          error: "Failed to analyze code",
          analysis: "",
        };
      }
    }),

  /**
   * Generate code from description
   */
  generateCode: protectedProcedure
    .input(
      z.object({
        description: z.string(),
        language: z.string(),
        context: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      try {
        const prompt = `Generate ${input.language} code based on this description:

${input.description}

${input.context ? `Context/Requirements: ${input.context}` : ""}

Provide clean, well-commented code that follows best practices for ${input.language}.`;

        const response = await invokeLLM({
          tier: "cloud", // code generation: needs reliable correctness
          messages: [
            {
              role: "system",
              content: `You are an expert ${input.language} developer. Generate clean, production-ready code.`,
            },
            {
              role: "user",
              content: prompt,
            },
          ],
        });

        const content = response.choices[0]?.message?.content || "";
        const code = typeof content === "string" ? content : "";

        // Extract code from markdown if wrapped
        const codeMatch = code.match(/```[\w]*\n([\s\S]*?)\n```/);
        const cleanCode = codeMatch ? codeMatch[1] : code;

        return {
          success: true,
          code: cleanCode,
        };
      } catch (error) {
        return {
          success: false,
          error: "Failed to generate code",
          code: "",
        };
      }
    }),

  /**
   * Explain code
   */
  explainCode: protectedProcedure
    .input(
      z.object({
        code: z.string(),
        language: z.string(),
      })
    )
    .mutation(async ({ input }) => {
      try {
        const prompt = `Explain this ${input.language} code in simple terms. Break down what it does, how it works, and why it's written this way.

Code:
\`\`\`${input.language}
${input.code}
\`\`\`

Provide:
1. High-level overview
2. Step-by-step explanation
3. Key concepts used
4. Common use cases`;

        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content:
                "You are a patient code tutor. Explain code clearly for learners of all levels.",
            },
            {
              role: "user",
              content: prompt,
            },
          ],
        });

        const explanationContent = response.choices[0]?.message?.content || "";
        const explanation = typeof explanationContent === "string" ? explanationContent : "";

        return {
          success: true,
          explanation,
        };
      } catch (error) {
        return {
          success: false,
          error: "Failed to explain code",
          explanation: "",
        };
      }
    }),

  /**
   * Refactor code
   */
  refactorCode: protectedProcedure
    .input(
      z.object({
        code: z.string(),
        language: z.string(),
        goal: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      try {
        const prompt = `Refactor this ${input.language} code to be:
${input.goal || "cleaner, more efficient, and more maintainable"}

Current code:
\`\`\`${input.language}
${input.code}
\`\`\`

Provide the refactored code with explanations of changes made.`;

        const response = await invokeLLM({
          tier: "cloud", // code generation/refactor: needs reliable correctness
          messages: [
            {
              role: "system",
              content: `You are an expert code refactorer. Improve code quality while maintaining functionality.`,
            },
            {
              role: "user",
              content: prompt,
            },
          ],
        });

        const responseContent = response.choices[0]?.message?.content || "";
        const content = typeof responseContent === "string" ? responseContent : "";

        // Extract code from markdown if wrapped
        const codeMatch = content.match(/```[\w]*\n([\s\S]*?)\n```/);
        const refactoredCode = codeMatch ? codeMatch[1] : content;

        return {
          success: true,
          refactoredCode,
          explanation: content,
        };
      } catch (error) {
        return {
          success: false,
          error: "Failed to refactor code",
          refactoredCode: "",
          explanation: "",
        };
      }
    }),
});
