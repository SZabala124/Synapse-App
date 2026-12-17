import { v } from "convex/values";
import { mutation, query, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { assertAdmin, isKnownAdmin } from "./users";

export function nextTermDate(timestamp) {
  const date = new Date(timestamp);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + 3);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay) + 7);
  return date.getTime();
}

export async function currentTerm(ctx) {
  return await ctx.db.query("academicTerms").withIndex("by_key", (q) => q.eq("key", "free")).unique();
}

export const status = query({
  args: { adminEmail: v.string() },
  returns: v.any(),
  handler: async (ctx, args) => {
    await assertAdmin(ctx, args.adminEmail);
    return await currentTerm(ctx);
  },
});

export const reset = mutation({
  args: { adminEmail: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await assertAdmin(ctx, args.adminEmail);
    const term = await currentTerm(ctx);
    if (term?.processing) {
      await ctx.scheduler.runAfter(0, internal.academicTerms.resetBatch, { startedAt: term.startedAt, cursor: null });
      return null;
    }
    await startTerm(ctx, term);
    return null;
  },
});

export const updateDisplayName = mutation({
  args: { adminEmail: v.string(), displayName: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await assertAdmin(ctx, args.adminEmail);
    const displayName = args.displayName.trim();
    if (displayName.length > 60) throw new Error("El nombre del trimestre no puede superar 60 caracteres.");
    const term = await currentTerm(ctx);
    if (!term) throw new Error("El trimestre aún no está configurado.");
    await ctx.db.patch(term._id, { displayName: displayName || undefined });
    return null;
  },
});

async function startTerm(ctx, term) {
  const startedAt = Date.now();
  const resetAt = nextTermDate(startedAt);
  const data = { key: "free", startedAt, resetAt, processing: true, processed: 0 };
  if (term) await ctx.db.patch(term._id, data);
  else await ctx.db.insert("academicTerms", data);
  await ctx.scheduler.runAfter(0, internal.academicTerms.resetBatch, { startedAt, cursor: null });
  await ctx.scheduler.runAt(resetAt, internal.academicTerms.automaticReset, { startedAt });
}

export const automaticReset = internalMutation({
  args: { startedAt: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const term = await currentTerm(ctx);
    // A manual reset invalidates the previously scheduled reset.
    if (term?.startedAt === args.startedAt) await startTerm(ctx, term);
    return null;
  },
});

export const resetBatch = internalMutation({
  args: { startedAt: v.number(), cursor: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const term = await currentTerm(ctx);
    if (term?.startedAt !== args.startedAt) return null;
    const page = await ctx.db.query("users").paginate({ cursor: args.cursor, numItems: 100 });
    let processed = term.processed;
    for (const user of page.page) {
      if (await isKnownAdmin(ctx, user.email ?? "")) continue;
      const selectionAlreadyReset = user.subjectSelectionPeriodStart === term.startedAt;
      await ctx.db.patch(user._id, {
        careerSelectionEditsRemaining: 1,
        careerSelectionPeriodStart: term.startedAt,
        careerSelectionPeriodEnd: term.resetAt,
        careerSelectionUpdatedAt: Date.now(),
        ...(!selectionAlreadyReset ? { selectedSubjectCodes: [], subjectSelectionModalSeen: false } : {}),
        subjectSelectionEditsRemaining: 2,
        subjectSelectionPeriodStart: term.startedAt,
        subjectSelectionPeriodEnd: term.resetAt,
        subjectSelectionUpdatedAt: Date.now(),
        proMaterialUses: [],
        proMaterialAccessVersion: 1,
        proMaterialPeriodStart: term.startedAt,
        proMaterialPeriodEnd: term.resetAt,
        toolUses: [],
        toolUsePeriodStart: term.startedAt,
        toolUsePeriodEnd: term.resetAt,
      });
      if (!selectionAlreadyReset) processed++;
    }
    await ctx.db.patch(term._id, { processed, processing: !page.isDone });
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.academicTerms.resetBatch, { startedAt: args.startedAt, cursor: page.continueCursor });
    return null;
  },
});
