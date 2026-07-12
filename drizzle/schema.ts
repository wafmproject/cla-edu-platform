import {
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
  boolean,
  decimal,
  json,
  date,
  datetime,
} from "drizzle-orm/mysql-core";
import { relations } from "drizzle-orm";

/**
 * Core user table backing auth flow.
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  passwordHash: varchar("passwordHash", { length: 255 }),
  emailVerified: boolean("emailVerified").default(false),
  emailVerifyTokenHash: varchar("emailVerifyTokenHash", { length: 128 }),
  emailVerifyExpires: timestamp("emailVerifyExpires"),
  resetPasswordTokenHash: varchar("resetPasswordTokenHash", { length: 128 }),
  resetPasswordExpires: timestamp("resetPasswordExpires"),
  role: mysqlEnum("role", ["user", "admin", "super_admin"]).default("user").notNull(),
  isSuperAdmin: boolean("isSuperAdmin").default(false),
  
  // Subscription & Premium
  subscriptionTier: mysqlEnum("subscriptionTier", ["free", "premium"]).default("free").notNull(),
  subscriptionStatus: mysqlEnum("subscriptionStatus", ["active", "cancelled", "expired", "trial"]).default("active"),
  stripeCustomerId: varchar("stripeCustomerId", { length: 255 }),
  stripeSubscriptionId: varchar("stripeSubscriptionId", { length: 255 }),
  subscriptionStartDate: timestamp("subscriptionStartDate"),
  subscriptionEndDate: timestamp("subscriptionEndDate"),
  
  // Onboarding & Preferences
  learningGoal: varchar("learningGoal", { length: 255 }), // e.g., "web-development", "data-science", "general"
  recommendedPath: varchar("recommendedPath", { length: 255 }), // recommended course path ID
  onboardingCompleted: boolean("onboardingCompleted").default(false),
  
  // Gamification
  totalXP: int("totalXP").default(0),
  level: int("level").default(1),
  currentStreakDays: int("currentStreakDays").default(0),
  longestStreakDays: int("longestStreakDays").default(0),
  lastActivityDate: date("lastActivityDate"),
  freezeDaysRemaining: int("freezeDaysRemaining").default(2), // 2 freeze days per month
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * Courses - Main course entities
 */
export const courses = mysqlTable("courses", {
  id: int("id").autoincrement().primaryKey(),
  slug: varchar("slug", { length: 255 }).notNull().unique(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  icon: varchar("icon", { length: 255 }), // emoji or icon name
  category: mysqlEnum("category", [
    "programming",
    "web-development",
    "data-science",
    "mathematics",
    "algorithms",
    "databases",
    "devops",
    "ai-ml",
    "other",
  ]).notNull(),
  difficulty: mysqlEnum("difficulty", ["beginner", "intermediate", "advanced"]).notNull(),
  language: varchar("language", { length: 64 }), // e.g., "python", "javascript"
  
  // Course metadata
  totalLessons: int("totalLessons").default(0),
  estimatedHours: decimal("estimatedHours", { precision: 5, scale: 1 }),
  enrollmentCount: int("enrollmentCount").default(0),
  
  // Premium flag
  isPremium: boolean("isPremium").default(false),
  
  // Ordering
  displayOrder: int("displayOrder").default(0),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Course = typeof courses.$inferSelect;
export type InsertCourse = typeof courses.$inferInsert;

/**
 * Lessons - Individual lessons within courses
 */
export const lessons = mysqlTable("lessons", {
  id: int("id").autoincrement().primaryKey(),
  courseId: int("courseId").notNull(),
  slug: varchar("slug", { length: 255 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  
  // Content
  theoryContent: text("theoryContent"), // markdown content
  exampleCode: text("exampleCode"),
  
  // Lesson type
  lessonType: mysqlEnum("lessonType", ["theory", "challenge", "quiz", "project"]).notNull(),
  
  // Ordering
  displayOrder: int("displayOrder").default(0),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Lesson = typeof lessons.$inferSelect;
export type InsertLesson = typeof lessons.$inferInsert;

/**
 * Exercises - Code exercises within lessons
 */
export const exercises = mysqlTable("exercises", {
  id: int("id").autoincrement().primaryKey(),
  lessonId: int("lessonId").notNull(),
  slug: varchar("slug", { length: 255 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  
  // Code setup
  language: varchar("language", { length: 64 }).notNull(), // e.g., "python", "javascript"
  starterCode: text("starterCode"),
  solution: text("solution"),
  
  // Test cases
  testCases: json("testCases"), // Array of test cases
  
  // XP reward
  xpReward: int("xpReward").default(10),
  
  // Difficulty
  difficulty: mysqlEnum("difficulty", ["easy", "medium", "hard"]).default("easy"),
  
  // Ordering
  displayOrder: int("displayOrder").default(0),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Exercise = typeof exercises.$inferSelect;
export type InsertExercise = typeof exercises.$inferInsert;

/**
 * User Progress - Track user progress through courses and lessons
 */
export const userProgress = mysqlTable("userProgress", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  courseId: int("courseId").notNull(),
  
  // Progress tracking
  completedLessons: int("completedLessons").default(0),
  totalLessons: int("totalLessons").default(0),
  progressPercentage: decimal("progressPercentage", { precision: 5, scale: 2 }).default("0.00"),
  
  // Status
  status: mysqlEnum("status", ["not-started", "in-progress", "completed"]).default("not-started"),
  
  // Dates
  startedAt: timestamp("startedAt"),
  completedAt: timestamp("completedAt"),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type UserProgress = typeof userProgress.$inferSelect;
export type InsertUserProgress = typeof userProgress.$inferInsert;

/**
 * Lesson Completion - Track individual lesson completions
 */
export const lessonCompletion = mysqlTable("lessonCompletion", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  lessonId: int("lessonId").notNull(),
  
  // Completion data
  completed: boolean("completed").default(false),
  xpEarned: int("xpEarned").default(0),
  
  // Dates
  completedAt: timestamp("completedAt"),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type LessonCompletion = typeof lessonCompletion.$inferSelect;
export type InsertLessonCompletion = typeof lessonCompletion.$inferInsert;

/**
 * Exercise Submissions - Track user exercise submissions
 */
export const exerciseSubmissions = mysqlTable("exerciseSubmissions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  exerciseId: int("exerciseId").notNull(),
  
  // Submission data
  code: text("code"),
  passed: boolean("passed").default(false),
  testResults: json("testResults"), // Array of test results
  xpEarned: int("xpEarned").default(0),
  
  // Dates
  submittedAt: timestamp("submittedAt").defaultNow().notNull(),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ExerciseSubmission = typeof exerciseSubmissions.$inferSelect;
export type InsertExerciseSubmission = typeof exerciseSubmissions.$inferInsert;

/**
 * Streaks - Track user daily streaks
 */
export const streaks = mysqlTable("streaks", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().unique(),
  
  // Streak data
  currentStreak: int("currentStreak").default(0),
  longestStreak: int("longestStreak").default(0),
  freezeDaysUsed: int("freezeDaysUsed").default(0),
  
  // Dates
  lastActivityDate: date("lastActivityDate"),
  streakStartDate: date("streakStartDate"),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Streak = typeof streaks.$inferSelect;
export type InsertStreak = typeof streaks.$inferInsert;

/**
 * Badges - Achievements/badges earned by users
 */
export const badges = mysqlTable("badges", {
  id: int("id").autoincrement().primaryKey(),
  slug: varchar("slug", { length: 255 }).notNull().unique(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  icon: varchar("icon", { length: 255 }), // emoji or icon name
  
  // Badge type
  badgeType: mysqlEnum("badgeType", [
    "streak",
    "completion",
    "achievement",
    "milestone",
    "special",
  ]).notNull(),
  
  // Criteria
  criteria: json("criteria"), // e.g., { type: "streak", days: 7 }
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Badge = typeof badges.$inferSelect;
export type InsertBadge = typeof badges.$inferInsert;

/**
 * User Badges - Track badges earned by users
 */
export const userBadges = mysqlTable("userBadges", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  badgeId: int("badgeId").notNull(),
  
  // Earned date
  earnedAt: timestamp("earnedAt").defaultNow().notNull(),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type UserBadge = typeof userBadges.$inferSelect;
export type InsertUserBadge = typeof userBadges.$inferInsert;

/**
 * Certificates - Course completion certificates
 */
export const certificates = mysqlTable("certificates", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  courseId: int("courseId").notNull(),
  
  // Certificate data
  certificateNumber: varchar("certificateNumber", { length: 255 }).notNull().unique(),
  issuedAt: timestamp("issuedAt").defaultNow().notNull(),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Certificate = typeof certificates.$inferSelect;
export type InsertCertificate = typeof certificates.$inferInsert;

/**
 * Leaderboard - User rankings
 */
export const leaderboard = mysqlTable("leaderboard", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  
  // Ranking data
  rank: int("rank"),
  weeklyXP: int("weeklyXP").default(0),
  totalXP: int("totalXP").default(0),
  
  // Period
  period: mysqlEnum("period", ["weekly", "monthly", "all-time"]).notNull(),
  
  // Dates
  weekStartDate: date("weekStartDate"),
  monthStartDate: date("monthStartDate"),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Leaderboard = typeof leaderboard.$inferSelect;
export type InsertLeaderboard = typeof leaderboard.$inferInsert;

/**
 * Friends - User friendships for challenges
 */
export const friends = mysqlTable("friends", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  friendId: int("friendId").notNull(),
  
  // Status
  status: mysqlEnum("status", ["pending", "accepted", "blocked"]).default("pending"),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Friend = typeof friends.$inferSelect;
export type InsertFriend = typeof friends.$inferInsert;

/**
 * Challenges - Friend challenges
 */
export const challenges = mysqlTable("challenges", {
  id: int("id").autoincrement().primaryKey(),
  challengerId: int("challengerId").notNull(),
  challengedId: int("challengedId").notNull(),
  
  // Challenge data
  exerciseId: int("exerciseId"),
  courseId: int("courseId"),
  
  // Status
  status: mysqlEnum("status", ["pending", "accepted", "completed", "declined"]).default("pending"),
  
  // Results
  challengerScore: int("challengerScore"),
  challengedScore: int("challengedScore"),
  winner: int("winner"), // user ID of winner
  
  // Dates
  startedAt: timestamp("startedAt"),
  completedAt: timestamp("completedAt"),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Challenge = typeof challenges.$inferSelect;
export type InsertChallenge = typeof challenges.$inferInsert;
export const tickets = mysqlTable("tickets", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  subject: varchar("subject", { length: 255 }).notNull(),
  description: text("description"),
  status: mysqlEnum("status", ["open", "closed", "escalated"]).default("open").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  closedAt: timestamp("closedAt"),
});

/**
 * Payment provider config — lets a super_admin turn Stripe/PayPal/Paddle on
 * or off independently (1, 2, or all 3 active at once) and pick a default.
 * Actual API secrets always stay in environment variables, never here — this
 * table only tracks the admin's on/off + default choice.
 */
export const paymentProviderConfig = mysqlTable("paymentProviderConfig", {
  id: int("id").autoincrement().primaryKey(),
  provider: mysqlEnum("provider", ["stripe", "paypal", "paddle"]).notNull().unique(),
  enabled: boolean("enabled").default(false).notNull(),
  isDefault: boolean("isDefault").default(false).notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  updatedBy: int("updatedBy"), // userId of the admin who last changed this
});

export type PaymentProviderConfig = typeof paymentProviderConfig.$inferSelect;
export type InsertPaymentProviderConfig = typeof paymentProviderConfig.$inferInsert;

export const ticketsRelations = relations(tickets, ({ one }) => ({
  user: one(users, { fields: [tickets.userId], references: [users.id] }),
}));

/**
 * Subscriptions - Subscription records for audit trail
 */
export const subscriptions = mysqlTable("subscriptions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  
  // Subscription data
  stripeSubscriptionId: varchar("stripeSubscriptionId", { length: 255 }),
  stripeCustomerId: varchar("stripeCustomerId", { length: 255 }),
  plan: mysqlEnum("plan", ["free", "premium"]).notNull(),
  
  // Status
  status: mysqlEnum("status", ["active", "cancelled", "expired", "trial"]).default("active"),
  
  // Dates
  startDate: timestamp("startDate").defaultNow().notNull(),
  endDate: timestamp("endDate"),
  renewalDate: timestamp("renewalDate"),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Subscription = typeof subscriptions.$inferSelect;
export type InsertSubscription = typeof subscriptions.$inferInsert;

/**
 * Relations
 */
export const coursesRelations = relations(courses, ({ many }) => ({
  lessons: many(lessons),
  userProgress: many(userProgress),
  certificates: many(certificates),
}));

export const lessonsRelations = relations(lessons, ({ one, many }) => ({
  course: one(courses, {
    fields: [lessons.courseId],
    references: [courses.id],
  }),
  exercises: many(exercises),
  completions: many(lessonCompletion),
}));

export const lessonCompletionRelations = relations(lessonCompletion, ({ one }) => ({
  user: one(users, {
    fields: [lessonCompletion.userId],
    references: [users.id],
  }),
  lesson: one(lessons, {
    fields: [lessonCompletion.lessonId],
    references: [lessons.id],
  }),
}));

export const exerciseSubmissionsRelations = relations(exerciseSubmissions, ({ one }) => ({
  user: one(users, {
    fields: [exerciseSubmissions.userId],
    references: [users.id],
  }),
  exercise: one(exercises, {
    fields: [exerciseSubmissions.exerciseId],
    references: [exercises.id],
  }),
}));

export const streaksRelations = relations(streaks, ({ one }) => ({
  user: one(users, {
    fields: [streaks.userId],
    references: [users.id],
  }),
}));

export const friendsRelations = relations(friends, ({ one }) => ({
  user: one(users, {
    fields: [friends.userId],
    references: [users.id],
  }),
  friend: one(users, {
    fields: [friends.friendId],
    references: [users.id],
  }),
}));

export const challengesRelations = relations(challenges, ({ one }) => ({
  challenger: one(users, {
    fields: [challenges.challengerId],
    references: [users.id],
  }),
  challenged: one(users, {
    fields: [challenges.challengedId],
    references: [users.id],
  }),
  exercise: one(exercises, {
    fields: [challenges.exerciseId],
    references: [exercises.id],
  }),
  course: one(courses, {
    fields: [challenges.courseId],
    references: [courses.id],
  }),
}));

export const leaderboardRelations = relations(leaderboard, ({ one }) => ({
  user: one(users, {
    fields: [leaderboard.userId],
    references: [users.id],
  }),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  user: one(users, {
    fields: [subscriptions.userId],
    references: [users.id],
  }),
}));



export const exercisesRelations = relations(exercises, ({ one, many }) => ({
  lesson: one(lessons, {
    fields: [exercises.lessonId],
    references: [lessons.id],
  }),
  submissions: many(exerciseSubmissions),
}));

export const userProgressRelations = relations(userProgress, ({ one }) => ({
  user: one(users, {
    fields: [userProgress.userId],
    references: [users.id],
  }),
  course: one(courses, {
    fields: [userProgress.courseId],
    references: [courses.id],
  }),
}));

export const certificatesRelations = relations(certificates, ({ one }) => ({
  user: one(users, {
    fields: [certificates.userId],
    references: [users.id],
  }),
  course: one(courses, {
    fields: [certificates.courseId],
    references: [courses.id],
  }),
}));
