import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { mutation, query } from "./_generated/server";
import { canonicalizeProfessorAssignments, professorCoursesForCode, resolveProfessorCourse } from "./professorCourses";
import { assertAdmin, isAdmin } from "./users";
import { requireAuthenticatedEmail } from "./security";

const ratingValidator = v.object({
  explanation: v.number(),
  treatment: v.number(),
  exercises: v.number(),
  punctuality: v.number(),
  gradingSpeed: v.number(),
  correction: v.number(),
  classAlignment: v.number(),
  evaluationDifficulty: v.number(),
});

const EMPTY_SUMS = {
  explanation: 0,
  treatment: 0,
  exercises: 0,
  punctuality: 0,
  gradingSpeed: 0,
  correction: 0,
  classAlignment: 0,
  evaluationDifficulty: 0,
};
const CATEGORY_KEYS = Object.keys(EMPTY_SUMS);
const courseAssignmentValidator = v.object({ code: v.string(), name: v.string() });

export const list = query({
  args: { userEmail: v.string(), includeArchived: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const { email } = await requireAuthenticatedEmail(ctx, args.userEmail);
    const includeArchived = Boolean(args.includeArchived && await isAdmin(ctx, email));
    const active = await ctx.db.query("professors")
      .withIndex("by_active_name", (q) => q.eq("active", true))
      .take(500);
    const archived = includeArchived
      ? await ctx.db.query("professors")
        .withIndex("by_active_name", (q) => q.eq("active", false))
        .take(500)
      : [];
    return [...active, ...archived]
      .sort((a, b) => a.name.localeCompare(b.name, "es"))
      .map(({ _id, name, courseCodes, courseAssignments, careerIds, ratingCount, ratingSums, ratingCategoryCounts, active: isActive, createdAt, updatedAt }) => {
        const assignments = courseAssignments?.length
          ? courseAssignments
          : courseCodes.flatMap((code) => professorCoursesForCode(code));
        const canonicalAssignments = canonicalizeProfessorAssignments(assignments);
        return {
          _id, name,
          courseCodes: [...new Set(canonicalAssignments.map(({ code }) => code))],
          courseAssignments: canonicalAssignments,
          careerIds: [...new Set(canonicalAssignments.flatMap(({ code, name }) => resolveProfessorCourse(code, name)?.careerIds ?? []))],
          ratingCount, ratingSums, ratingCategoryCounts, active: isActive, createdAt, updatedAt,
        };
      });
  },
});

export const reviews = query({
  args: { userEmail: v.string(), professorId: v.id("professors"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    await requireAuthenticatedEmail(ctx, args.userEmail);
    const page = await ctx.db.query("professorReviews")
      .withIndex("by_professor", (q) => q.eq("professorId", args.professorId))
      .order("desc")
      .paginate(args.paginationOpts);
    return {
      ...page,
      page: page.page.map(({ _id, comment, ratings, createdAt, updatedAt }) => ({ _id, comment, ratings, createdAt, updatedAt })),
    };
  },
});

export const myReview = query({
  args: { userEmail: v.string(), professorId: v.id("professors") },
  handler: async (ctx, args) => {
    const { subject } = await requireAuthenticatedEmail(ctx, args.userEmail);
    const voterKey = await hashIdentity(subject);
    const row = await ctx.db.query("professorReviews")
      .withIndex("by_professor_voter", (q) => q.eq("professorId", args.professorId).eq("voterKey", voterKey))
      .first();
    return row ? { comment: row.comment, ratings: row.ratings } : null;
  },
});

export const save = mutation({
  args: {
    userEmail: v.string(),
    professorId: v.id("professors"),
    comment: v.string(),
    ratings: ratingValidator,
  },
  handler: async (ctx, args) => {
    const { subject } = await requireAuthenticatedEmail(ctx, args.userEmail);
    const comment = args.comment.trim();
    if (comment.length > 1200) throw new Error("El comentario no puede superar 1200 caracteres.");
    for (const score of Object.values(args.ratings)) {
      if (!Number.isInteger(score) || score < 1 || score > 5) throw new Error("Cada calificación debe ser de 1 a 5 estrellas.");
    }

    const professor = await ctx.db.get(args.professorId);
    if (!professor?.active) throw new Error("Este profesor ya no está disponible para recibir evaluaciones.");
    const voterKey = await hashIdentity(subject);
    const existing = await ctx.db.query("professorReviews")
      .withIndex("by_professor_voter", (q) => q.eq("professorId", args.professorId).eq("voterKey", voterKey))
      .first();
    const now = Date.now();
    const nextSums = { ...EMPTY_SUMS, ...professor.ratingSums };
    const nextCategoryCounts = professor.ratingCategoryCounts ?? Object.fromEntries(
      CATEGORY_KEYS.map((category, index) => [category, index < 6 ? professor.ratingCount : 0]),
    );
    for (const category of CATEGORY_KEYS) {
      const previousRating = existing?.ratings[category];
      if (previousRating === undefined) {
        nextSums[category] += args.ratings[category];
        nextCategoryCounts[category] += 1;
      } else {
        nextSums[category] += args.ratings[category] - previousRating;
      }
    }
    await ctx.db.patch(args.professorId, {
      ratingCount: professor.ratingCount + (existing ? 0 : 1),
      ratingSums: nextSums,
      ratingCategoryCounts: nextCategoryCounts,
      updatedAt: now,
    });

    const review = {
      professorId: args.professorId,
      voterKey,
      comment,
      ratings: args.ratings,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    if (existing) await ctx.db.patch(existing._id, review);
    else await ctx.db.insert("professorReviews", review);
    return { updated: Boolean(existing) };
  },
});

export const removeMyReview = mutation({
  args: { userEmail: v.string(), professorId: v.id("professors") },
  handler: async (ctx, args) => {
    const { subject } = await requireAuthenticatedEmail(ctx, args.userEmail);
    const voterKey = await hashIdentity(subject);
    const review = await ctx.db.query("professorReviews")
      .withIndex("by_professor_voter", (q) => q.eq("professorId", args.professorId).eq("voterKey", voterKey))
      .first();
    if (!review) return false;

    const professor = await ctx.db.get(args.professorId);
    if (professor) {
      const nextSums = { ...EMPTY_SUMS, ...professor.ratingSums };
      const nextCategoryCounts = professor.ratingCategoryCounts ?? Object.fromEntries(
        CATEGORY_KEYS.map((category, index) => [category, index < 6 ? professor.ratingCount : 0]),
      );
      for (const category of CATEGORY_KEYS) {
        const score = review.ratings[category];
        if (score === undefined) continue;
        nextSums[category] = Math.max(0, nextSums[category] - score);
        nextCategoryCounts[category] = Math.max(0, nextCategoryCounts[category] - 1);
      }
      await ctx.db.patch(args.professorId, {
        ratingCount: Math.max(0, professor.ratingCount - 1),
        ratingSums: nextSums,
        ratingCategoryCounts: nextCategoryCounts,
        updatedAt: Date.now(),
      });
    }
    await ctx.db.delete(review._id);
    return true;
  },
});

export const removeReview = mutation({
  args: { adminEmail: v.string(), reviewId: v.id("professorReviews") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await assertAdmin(ctx, args.adminEmail);
    const review = await ctx.db.get(args.reviewId);
    if (!review) throw new Error("La evaluación ya no está disponible.");

    const professor = await ctx.db.get(review.professorId);
    if (professor) {
      const nextSums = { ...EMPTY_SUMS, ...professor.ratingSums };
      const nextCategoryCounts = professor.ratingCategoryCounts ?? Object.fromEntries(
        CATEGORY_KEYS.map((category, index) => [category, index < 6 ? professor.ratingCount : 0]),
      );
      for (const category of CATEGORY_KEYS) {
        const score = review.ratings[category];
        if (score === undefined) continue;
        nextSums[category] = Math.max(0, nextSums[category] - score);
        nextCategoryCounts[category] = Math.max(0, nextCategoryCounts[category] - 1);
      }
      await ctx.db.patch(review.professorId, {
        ratingCount: Math.max(0, professor.ratingCount - 1),
        ratingSums: nextSums,
        ratingCategoryCounts: nextCategoryCounts,
        updatedAt: Date.now(),
      });
    }
    await ctx.db.delete(args.reviewId);
    return null;
  },
});

export const manage = mutation({
  args: {
    adminEmail: v.string(),
    professorId: v.optional(v.id("professors")),
    name: v.string(),
    courseCodes: v.optional(v.array(v.string())),
    courseAssignments: v.optional(v.array(courseAssignmentValidator)),
    active: v.boolean(),
  },
  handler: async (ctx, args) => {
    await assertAdmin(ctx, args.adminEmail);
    const name = args.name.trim().replace(/\s+/g, " ");
    if (name.length < 3 || name.length > 100) throw new Error("El nombre debe tener entre 3 y 100 caracteres.");
    const legacyCodes = [...new Set(args.courseCodes ?? [])];
    const unknownLegacyCodes = args.courseAssignments ? [] : legacyCodes.filter((code) => !professorCoursesForCode(code).length);
    if (unknownLegacyCodes.length) throw new Error(`No se reconocieron estas materias: ${unknownLegacyCodes.join(", ")}`);
    const requestedAssignments = args.courseAssignments ?? legacyCodes
      .flatMap((code) => professorCoursesForCode(code));
    const assignmentsByIdentity = new Map();
    for (const assignment of requestedAssignments) {
      const canonical = resolveProfessorCourse(assignment.code, assignment.name);
      if (canonical) assignmentsByIdentity.set(canonical.id, canonical);
    }
    const unknownAssignments = requestedAssignments.filter((assignment) => !resolveProfessorCourse(assignment.code, assignment.name));
    if (unknownAssignments.length) throw new Error(`No se reconocieron estas materias: ${unknownAssignments.map(({ code, name }) => `${code} · ${name}`).join(", ")}`);
    const courseAssignments = [...assignmentsByIdentity.values()].map(({ code, name }) => ({ code, name }));
    if (courseAssignments.length === 0 || courseAssignments.length > 100) throw new Error("Asigna al menos una materia y no más de 100.");
    const courseCodes = [...new Set(courseAssignments.map(({ code }) => code))];
    const careerIds = [...new Set([...assignmentsByIdentity.values()].flatMap((course) => course.careerIds))];
    const now = Date.now();
    if (args.professorId) {
      const existing = await ctx.db.get(args.professorId);
      if (!existing) throw new Error("No se encontró el profesor.");
      await ctx.db.patch(args.professorId, { name, courseCodes, courseAssignments, careerIds, active: args.active, updatedAt: now });
      return args.professorId;
    }
    return await ctx.db.insert("professors", {
      name,
      courseCodes,
      courseAssignments,
      careerIds,
      ratingCount: 0,
      ratingSums: { ...EMPTY_SUMS },
      ratingCategoryCounts: Object.fromEntries(CATEGORY_KEYS.map((category) => [category, 0])),
      active: args.active,
      createdAt: now,
      updatedAt: now,
    });
  },
});

async function hashIdentity(subject) {
  const bytes = new TextEncoder().encode(`synapse-professor-review-v1:${subject}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
