import { v } from "convex/values";
import { internalQuery } from "./_generated/server";
import { isKnownAdmin } from "./users";

const MAX_FILE_SIZE = 50 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"]);

export const authorizeUpload = internalQuery({
  args: {
    actorEmail: v.string(),
    mimeType: v.string(),
    size: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (!(await isKnownAdmin(ctx, args.actorEmail))) throw new Error("Solo administradores pueden subir materiales.");
    if (!ALLOWED_MIME_TYPES.has(args.mimeType)) throw new Error("El tipo de archivo no está permitido.");
    if (!Number.isFinite(args.size) || args.size <= 0 || args.size > MAX_FILE_SIZE) {
      throw new Error("El archivo debe pesar entre 1 byte y 50 MB.");
    }
    return null;
  },
});

export const authorizeDelete = internalQuery({
  args: { actorEmail: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (!(await isKnownAdmin(ctx, args.actorEmail))) throw new Error("Solo administradores pueden borrar materiales.");
    return null;
  },
});

export const authorizeDownload = internalQuery({
  args: {
    actorEmail: v.string(),
    storagePath: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const actorEmail = String(args.actorEmail).trim().toLowerCase();
    const users = await ctx.db.query("users").withIndex("email", (q) => q.eq("email", actorEmail)).take(10);
    const user = users.find((item) => item.userType === "admin") ?? users[0] ?? null;
    if (!user || user.userType === "blocked") throw new Error("La cuenta no tiene acceso a materiales.");

    let document = await ctx.db.query("documents")
      .withIndex("by_storage_path", (q) => q.eq("storagePath", args.storagePath)).first();
    const isImageAsset = !document;
    if (!document) {
      document = await ctx.db.query("documents")
        .withIndex("by_image_storage_path", (q) => q.eq("imageStoragePath", args.storagePath)).first();
    }
    if (!document) throw new Error("El archivo no corresponde a un material publicado.");
    const isCollaborator = users.some((item) => item.userType === "collaborator");
    if (await isKnownAdmin(ctx, actorEmail) || isCollaborator) return null;
    if (isImageAsset || String(document.level ?? "").toLowerCase() !== "pro") return null;

    const term = await ctx.db.query("academicTerms").withIndex("by_key", (q) => q.eq("key", "free")).unique();
    if (term?.processing) throw new Error("Se está reiniciando el trimestre. Intenta abrir el material en unos segundos.");
    const documentId = String(document._id);
    const unlockedIds = user.proMaterialAccessVersion === 1
      && (!term || user.proMaterialPeriodStart === term.startedAt)
      ? (user.proMaterialUses ?? [])
      : [];
    if (!unlockedIds.includes(documentId)) {
      throw new Error("Desbloquea este material con 15 Sybits antes de descargarlo.");
    }
    return null;
  },
});
