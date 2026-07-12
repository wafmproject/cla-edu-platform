import { router, publicProcedure, protectedProcedure } from "./_core/trpc";
import { z } from "zod";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { getDb } from "./db";
import { courses, lessons, userProgress, users } from "../drizzle/schema";
import { getLearnerProfile } from "./learner-profile";

export const personalizationRouter = router({
  /**
   * Recommends courses in the same category as what the student is already
   * studying (or their stated learningGoal), excluding ones already started.
   */
  getRecommendations: protectedProcedure
    .input(
      z.object({
        limit: z.number().min(1).max(20).default(5),
        category: z.string().optional(),
      })
    )
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];

      const profile = await getLearnerProfile(ctx.user.id);
      const startedCourseTitles = profile.activeCourses.map(c => c.title);

      const [userRow] = await db.select().from(users).where(eq(users.id, ctx.user.id)).limit(1);
      const category = input.category || profile.activeCourses[0]?.category || userRow?.learningGoal || undefined;

      const startedRows = await db
        .select({ courseId: userProgress.courseId })
        .from(userProgress)
        .where(eq(userProgress.userId, ctx.user.id));
      const startedIds = startedRows.map(r => r.courseId);

      const rows = await db
        .select()
        .from(courses)
        .where(category ? (eq(courses.category, category as any) as any) : undefined)
        .orderBy(desc(courses.enrollmentCount))
        .limit(input.limit + startedIds.length); // overfetch slightly to allow for exclusion filtering below

      const filtered = rows.filter(c => !startedIds.includes(c.id)).slice(0, input.limit);

      return filtered.map(c => ({
        id: c.id,
        type: "course" as const,
        title: c.title,
        reason:
          startedCourseTitles.length > 0
            ? `Matches your progress in ${startedCourseTitles[0]}`
            : `Popular ${c.category.replace("-", " ")} course`,
        difficulty: c.difficulty,
        estimatedTime: c.estimatedHours ? `${c.estimatedHours} hours` : "Self-paced",
        matchScore: category === c.category ? 90 : 70,
      }));
    }),

  /**
   * Infers a rough learning-style signal from actual completed-lesson types
   * (theory/challenge/quiz/project mix) rather than a fabricated label.
   */
  getLearningStyle: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) {
      return { style: "balanced", confidence: 0, breakdown: {} };
    }

    const rows = await db
      .select({ lessonType: lessons.lessonType, count: sql<number>`count(*)` })
      .from(sql`lessonCompletion`)
      .innerJoin(lessons, sql`lessonCompletion.lessonId = ${lessons.id}`)
      .where(sql`lessonCompletion.userId = ${ctx.user.id} AND lessonCompletion.completed = 1`)
      .groupBy(lessons.lessonType);

    const total = rows.reduce((sum, r) => sum + Number(r.count), 0);
    if (total === 0) {
      return { style: "not enough data yet", confidence: 0, breakdown: {} };
    }

    const breakdown: Record<string, number> = {};
    for (const r of rows) breakdown[r.lessonType] = Math.round((Number(r.count) / total) * 100);

    const dominant = rows.sort((a, b) => Number(b.count) - Number(a.count))[0]?.lessonType;
    const styleLabel: Record<string, string> = {
      theory: "reads through concepts before practicing",
      challenge: "learns by doing — jumps into exercises quickly",
      quiz: "learns through repeated testing/recall",
      project: "prefers building complete projects over isolated drills",
    };

    return {
      style: styleLabel[dominant ?? ""] ?? "balanced",
      confidence: Math.min(95, 40 + total * 5), // more completed lessons = more confident signal
      breakdown,
    };
  }),

  /**
   * Real weak-topic detection, reusing the same logic as the AI tutor's
   * learner profile (grouped by exercise language, <60% pass rate).
   */
  getSkillGaps: protectedProcedure.query(async ({ ctx }) => {
    const profile = await getLearnerProfile(ctx.user.id);
    return {
      weakTopics: profile.weakTopics,
      recentAccuracy: profile.recentAccuracy,
      recommendation:
        profile.weakTopics.length > 0
          ? `Focus extra practice on: ${profile.weakTopics.join(", ")}`
          : "No significant skill gaps detected in recent activity.",
    };
  }),

  /**
   * Real aggregate stats: total completed lessons, total XP, exercise
   * accuracy, and streak — all pulled from actual rows, not fabricated.
   */
  getLearningAnalytics: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return null;

    const profile = await getLearnerProfile(ctx.user.id);

    const [lessonStats] = await db
      .select({ count: sql<number>`count(*)`, totalXP: sql<number>`coalesce(sum(xpEarned), 0)` })
      .from(sql`lessonCompletion`)
      .where(sql`lessonCompletion.userId = ${ctx.user.id} AND lessonCompletion.completed = 1`);

    return {
      totalLessonsCompleted: Number(lessonStats?.count ?? 0),
      totalXPFromLessons: Number(lessonStats?.totalXP ?? 0),
      recentExerciseAccuracy: profile.recentAccuracy,
      currentStreak: profile.currentStreak,
      longestStreak: profile.longestStreak,
      activeCourses: profile.activeCourses,
    };
  }),

  /**
   * Recommends the next lesson in the student's most active course, based on
   * real displayOrder + completion state (not a fabricated "path").
   */
  getAdaptivePath: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { nextLesson: null };

    const [activeProgress] = await db
      .select()
      .from(userProgress)
      .where(and(eq(userProgress.userId, ctx.user.id), eq(userProgress.status, "in-progress")))
      .limit(1);

    if (!activeProgress) {
      return { nextLesson: null, message: "Start a course to get a personalized path." };
    }

    const completedRows = await db
      .select({ lessonId: sql<number>`lessonCompletion.lessonId` })
      .from(sql`lessonCompletion`)
      .where(sql`lessonCompletion.userId = ${ctx.user.id} AND lessonCompletion.completed = 1`);
    const completedIds = completedRows.map(r => Number(r.lessonId));

    const candidateLessons = await db
      .select()
      .from(lessons)
      .where(eq(lessons.courseId, activeProgress.courseId))
      .orderBy(lessons.displayOrder);

    const next = candidateLessons.find(l => !completedIds.includes(l.id));

    return {
      nextLesson: next
        ? { id: next.id, title: next.title, lessonType: next.lessonType, courseId: next.courseId }
        : null,
      courseProgress: Number(activeProgress.progressPercentage ?? 0),
    };
  }),

  /**
   * Real percentile vs. other users, based on totalXP (anonymized — no
   * other users' identities are exposed).
   */
  getPeerComparison: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { percentile: null, totalXP: 0 };

    const [userRow] = await db.select({ totalXP: users.totalXP }).from(users).where(eq(users.id, ctx.user.id)).limit(1);
    const totalXP = userRow?.totalXP ?? 0;

    const [lowerRow] = await db.select({ lowerCount: sql<number>`count(*)` }).from(users).where(sql`totalXP < ${totalXP}`);
    const [totalRow] = await db.select({ totalCount: sql<number>`count(*)` }).from(users);

    const lowerCount = Number(lowerRow?.lowerCount ?? 0);
    const totalCount = Number(totalRow?.totalCount ?? 0);
    const percentile = totalCount > 0 ? Math.round((lowerCount / totalCount) * 100) : null;

    return { percentile, totalXP, totalUsers: totalCount };
  }),

  /**
   * Suggests courses that roughly fit the time the student says they have,
   * matched against courses' estimatedHours.
   */
  getTimeBasedRecommendations: protectedProcedure
    .input(z.object({ availableMinutes: z.number().min(1).max(600).default(15) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return [];

      const profile = await getLearnerProfile(ctx.user.id);
      const category = profile.activeCourses[0]?.category;

      const rows = await db
        .select()
        .from(courses)
        .where(category ? (eq(courses.category, category as any) as any) : undefined)
        .orderBy(courses.estimatedHours)
        .limit(5);

      return rows.map(c => ({
        courseId: c.id,
        title: c.title,
        estimatedHours: c.estimatedHours,
        fitsAvailableTime: c.estimatedHours ? Number(c.estimatedHours) * 60 <= input.availableMinutes * 4 : true,
      }));
    }),

  /**
   * Filters courses by the student's stated learningGoal (a real column on
   * users, set via updatePreferences below).
   */
  getGoalBasedRecommendations: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return { recommendations: [], goal: null };

    const [user] = await db.select().from(users).where(eq(users.id, ctx.user.id)).limit(1);
    const goal = user?.learningGoal;

    if (!goal) {
      return { recommendations: [], goal: null, message: "Set a learning goal via updatePreferences to get tailored suggestions." };
    }

    const rows = await db
      .select()
      .from(courses)
      .where(eq(courses.category, goal as any))
      .orderBy(desc(courses.enrollmentCount))
      .limit(5);

    return { recommendations: rows, goal };
  }),

  /**
   * Recommends stepping difficulty up or down based on real recent
   * exercise accuracy.
   */
  getDifficultyAdjustment: protectedProcedure.query(async ({ ctx }) => {
    const profile = await getLearnerProfile(ctx.user.id);

    if (profile.recentAccuracy == null) {
      return { adjustment: "none" as const, reason: "Not enough recent exercise data yet." };
    }
    if (profile.recentAccuracy >= 90) {
      return {
        adjustment: "increase" as const,
        reason: `${profile.recentAccuracy}% recent accuracy — ready for harder material.`,
      };
    }
    if (profile.recentAccuracy < 50) {
      return {
        adjustment: "decrease" as const,
        reason: `${profile.recentAccuracy}% recent accuracy — consider reviewing fundamentals first.`,
      };
    }
    return {
      adjustment: "none" as const,
      reason: `${profile.recentAccuracy}% recent accuracy — current difficulty seems appropriate.`,
    };
  }),

  /**
   * Actually persists preferences to the users table (learningGoal,
   * recommendedPath), instead of returning a fake success with no write.
   */
  updatePreferences: protectedProcedure
    .input(
      z.object({
        learningGoal: z.string().optional(),
        recommendedPath: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) return { success: false, error: "Database unavailable" };

      const updates: Record<string, unknown> = {};
      if (input.learningGoal !== undefined) updates.learningGoal = input.learningGoal;
      if (input.recommendedPath !== undefined) updates.recommendedPath = input.recommendedPath;

      if (Object.keys(updates).length === 0) {
        return { success: false, error: "No fields to update" };
      }

      await db.update(users).set(updates).where(eq(users.id, ctx.user.id));
      return { success: true };
    }),
});
