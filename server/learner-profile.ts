/**
 * Builds a compact summary of a user's learning progress — recent lesson
 * completions, exercise accuracy, weak topics, and streak — for injection
 * into AI tutor prompts. This is what makes tutor hints/chat "know" what the
 * student has actually done, without re-sending their entire history as
 * tokens on every call (keeping local-Llama prompts small and cheap, and
 * cloud-Claude prompts cheap too).
 */
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "./db";
import {
  courses,
  exercises,
  exerciseSubmissions,
  lessonCompletion,
  lessons,
  streaks,
  userProgress,
} from "../drizzle/schema";

export type LearnerProfile = {
  userId: number;
  activeCourses: Array<{ title: string; category: string; progressPercentage: number }>;
  recentAccuracy: number | null; // 0-100, over the last 20 submissions
  weakTopics: string[]; // exercise languages/categories with low pass rate
  currentStreak: number;
  longestStreak: number;
  recentlyCompletedLessons: string[];
};

const RECENT_SUBMISSION_LIMIT = 20;
const RECENT_LESSON_LIMIT = 5;

/** Builds a structured learner profile from the DB. Returns null fields gracefully if data/DB is unavailable. */
export async function getLearnerProfile(userId: number): Promise<LearnerProfile> {
  const db = await getDb();

  const empty: LearnerProfile = {
    userId,
    activeCourses: [],
    recentAccuracy: null,
    weakTopics: [],
    currentStreak: 0,
    longestStreak: 0,
    recentlyCompletedLessons: [],
  };

  if (!db) return empty;

  const [activeCourseRows, recentSubmissions, streakRow, recentLessons] = await Promise.all([
    db
      .select({
        title: courses.title,
        category: courses.category,
        progressPercentage: userProgress.progressPercentage,
      })
      .from(userProgress)
      .innerJoin(courses, eq(userProgress.courseId, courses.id))
      .where(and(eq(userProgress.userId, userId), eq(userProgress.status, "in-progress")))
      .limit(5),

    db
      .select({
        passed: exerciseSubmissions.passed,
        language: exercises.language,
        difficulty: exercises.difficulty,
      })
      .from(exerciseSubmissions)
      .innerJoin(exercises, eq(exerciseSubmissions.exerciseId, exercises.id))
      .where(eq(exerciseSubmissions.userId, userId))
      .orderBy(desc(exerciseSubmissions.submittedAt))
      .limit(RECENT_SUBMISSION_LIMIT),

    db.select().from(streaks).where(eq(streaks.userId, userId)).limit(1),

    db
      .select({ title: lessons.title })
      .from(lessonCompletion)
      .innerJoin(lessons, eq(lessonCompletion.lessonId, lessons.id))
      .where(and(eq(lessonCompletion.userId, userId), eq(lessonCompletion.completed, true)))
      .orderBy(desc(lessonCompletion.completedAt))
      .limit(RECENT_LESSON_LIMIT),
  ]);

  const recentAccuracy =
    recentSubmissions.length > 0
      ? Math.round((recentSubmissions.filter(s => s.passed).length / recentSubmissions.length) * 100)
      : null;

  // Group recent submissions by language, find ones with a sub-60% pass rate
  // (and at least 2 attempts, so one unlucky try doesn't flag a "weak topic").
  const byLanguage = new Map<string, { pass: number; total: number }>();
  for (const s of recentSubmissions) {
    const key = s.language || "unknown";
    const entry = byLanguage.get(key) ?? { pass: 0, total: 0 };
    entry.total += 1;
    if (s.passed) entry.pass += 1;
    byLanguage.set(key, entry);
  }
  const weakTopics = Array.from(byLanguage.entries())
    .filter(([, v]) => v.total >= 2 && v.pass / v.total < 0.6)
    .map(([lang]) => lang);

  return {
    userId,
    activeCourses: activeCourseRows.map(c => ({
      title: c.title,
      category: c.category,
      progressPercentage: Number(c.progressPercentage ?? 0),
    })),
    recentAccuracy,
    weakTopics,
    currentStreak: streakRow[0]?.currentStreak ?? 0,
    longestStreak: streakRow[0]?.longestStreak ?? 0,
    recentlyCompletedLessons: recentLessons.map(l => l.title),
  };
}

/**
 * Renders a LearnerProfile as a short natural-language block suitable for
 * dropping straight into an AI system prompt. Kept compact on purpose.
 */
export function formatLearnerProfileForPrompt(profile: LearnerProfile): string {
  const lines: string[] = [];

  if (profile.activeCourses.length > 0) {
    lines.push(
      "Currently studying: " +
        profile.activeCourses
          .map(c => `${c.title} (${c.category}, ${c.progressPercentage}% complete)`)
          .join("; ")
    );
  }

  if (profile.recentAccuracy != null) {
    lines.push(`Recent exercise accuracy: ${profile.recentAccuracy}% (last ${RECENT_SUBMISSION_LIMIT} attempts).`);
  }

  if (profile.weakTopics.length > 0) {
    lines.push(`Struggling with: ${profile.weakTopics.join(", ")}. Prioritize extra scaffolding here.`);
  }

  if (profile.recentlyCompletedLessons.length > 0) {
    lines.push(`Recently completed lessons: ${profile.recentlyCompletedLessons.join(", ")}.`);
  }

  if (profile.currentStreak > 0) {
    lines.push(`Current streak: ${profile.currentStreak} day(s) (longest: ${profile.longestStreak}).`);
  }

  if (lines.length === 0) return "";

  return `Student learning profile (use this to personalize your response — reference their actual progress and adjust difficulty/tone accordingly, but don't just recite this list back to them):\n${lines.join("\n")}`;
}
