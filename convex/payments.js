import { v } from "convex/values";
import { action, mutation, query } from "./_generated/server";
import { assertAdmin, schedulePlanExpiration } from "./users";
import { requireAuthenticatedEmail } from "./security";
import { PLAN_PRICES, TOKEN_PACKAGES, tokenPackageById, quarterlyUpgrade, subscriptionEnd, purchaseOptions, resolvedPlanExpiration } from "./paymentPricing";

const REFERRAL_DISCOUNT_PERCENT = 7;

async function optionsForUser(ctx, email) {
  const user = await ctx.db.query("users").withIndex("email", (q) => q.eq("email", email)).first();
  const payment = await latestApproved(ctx, email);
  const now = Date.now();
  const options = Object.fromEntries(Object.keys(PLAN_PRICES).map((plan) => [plan, purchaseOptions(payment, user?.plan, plan, now, user?.planExpiresAt)]));
  const legacyDiscounts = await legacyReferralDiscounts(ctx, email, user);
  return applyAvailableDiscount(options, user, legacyDiscounts);
}

export const billingOptions = query({
  args: { userEmail: v.string() },
  returns: v.any(),
  handler: async (ctx, args) => {
    const { email } = await requireAuthenticatedEmail(ctx, args.userEmail);
    return await optionsForUser(ctx, email);
  },
});

export const paymentQuote = query({
  args: {
    userEmail: v.string(),
    plan: v.union(v.literal("pro"), v.literal("excellence")),
    billingPeriod: v.union(v.literal("monthly"), v.literal("bimonthly"), v.literal("quarterly")),
    referralCode: v.optional(v.string()),
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    const { email } = await requireAuthenticatedEmail(ctx, args.userEmail);
    return await paymentQuoteForUser(ctx, email, args.plan, args.billingPeriod, args.referralCode);
  },
});

export const packageQuote = query({
  args: {
    userEmail: v.string(),
    packageId: v.union(v.literal("basic"), v.literal("pro"), v.literal("premium"), v.literal("excellence"), v.literal("master")),
    referralCode: v.optional(v.string()),
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    const { email } = await requireAuthenticatedEmail(ctx, args.userEmail);
    const pack = tokenPackageById(args.packageId);
    const user = await ctx.db.query("users").withIndex("email", (q) => q.eq("email", email)).first();
    const legacyDiscounts = await legacyReferralDiscounts(ctx, email, user);
    const referral = await resolveReferral(ctx, email, args.referralCode);
    if (referral.error) return { package: pack, option: null, referralError: referral.error };
    const referralDiscountPercent = referral.referrer ? REFERRAL_DISCOUNT_PERCENT : 0;
    const quoted = applyPackageDiscount(user, pack, referralDiscountPercent, legacyDiscounts[`package:${pack.id}`] ?? 0);
    return { package: pack, option: quoted, referralCode: referral.code, referrerEmail: referral.referrerEmail, referralDiscountPercent, referralError: null };
  },
});

export const packageDiscounts = query({
  args: { userEmail: v.string() },
  returns: v.any(),
  handler: async (ctx, args) => {
    const { email } = await requireAuthenticatedEmail(ctx, args.userEmail);
    const user = await ctx.db.query("users").withIndex("email", (q) => q.eq("email", email)).first();
    const legacyDiscounts = await legacyReferralDiscounts(ctx, email, user);
    return Object.fromEntries(TOKEN_PACKAGES
      .filter((pack) => pack.id !== "free")
      .map((pack) => [pack.id, applyPackageDiscount(user, pack, 0, legacyDiscounts[`package:${pack.id}`] ?? 0).discountPercent]));
  },
});

async function latestApproved(ctx, email) {
  return await ctx.db.query("paymentRequests")
    .withIndex("by_user_status_resolved", (q) => q.eq("userEmail", email).eq("status", "approved"))
    .order("desc").first();
}

async function upgradeForUser(ctx, email) {
  const user = await ctx.db.query("users").withIndex("email", (q) => q.eq("email", email)).first();
  return quarterlyUpgrade(await latestApproved(ctx, email), user?.plan, Date.now());
}

export const quarterlyUpgradeOffer = query({
  args: { userEmail: v.string() },
  returns: v.any(),
  handler: async (ctx, args) => {
    const { email } = await requireAuthenticatedEmail(ctx, args.userEmail);
    return await upgradeForUser(ctx, email);
  },
});

export const planExpiration = query({
  args: { userEmail: v.string(), plan: v.string() },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, args) => {
    const { email } = await requireAuthenticatedEmail(ctx, args.userEmail);
    if (!["pro", "excellence"].includes(args.plan)) return null;
    const user = await ctx.db.query("users").withIndex("email", (q) => q.eq("email", email)).first();
    if (user?.userType === "collaborator") return user.planExpiresAt ?? null;
    const payment = await ctx.db.query("paymentRequests")
      .withIndex("by_user_status_resolved", (q) => q.eq("userEmail", email).eq("status", "approved"))
      .order("desc").first();
    return resolvedPlanExpiration(user, payment, args.plan);
  },
});


const BANKS = [
  ["0102", "Banco de Venezuela"],
  ["0104", "Venezolano de Credito"],
  ["0105", "Mercantil"],
  ["0108", "Provincial"],
  ["0114", "Bancaribe"],
  ["0115", "Banco Exterior"],
  ["0128", "Banco Caroni"],
  ["0134", "Banesco"],
  ["0137", "Sofitasa"],
  ["0138", "Banco Plaza"],
  ["0151", "BFC Banco Fondo Comun"],
  ["0156", "100% Banco"],
  ["0163", "Banco del Tesoro"],
  ["0166", "Banco Agricola de Venezuela"],
  ["0168", "Bancrecer"],
  ["0169", "Mi Banco"],
  ["0171", "Banco Activo"],
  ["0172", "Bancamiga"],
  ["0174", "Banplus"],
  ["0175", "Banco Bicentenario"],
  ["0191", "Banco Nacional de Credito"],
];

export const banks = query({
  args: {},
  handler: async () => BANKS.map(([code, name]) => ({ code, name, label: `${name} (${code})` })),
});

export const getBcvRate = action({
  args: {},
  handler: async () => {
    try {
      const response = await fetch("https://ve.dolarapi.com/v1/dolares/oficial", {
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error(`BCV rate request failed: ${response.status}`);
      const data = await response.json();
      const rawRate = Number(data?.promedio ?? data?.venta ?? data?.precio);
      if (!Number.isFinite(rawRate) || rawRate <= 0) throw new Error("BCV rate response did not include a valid rate.");
      return {
        rate: roundMoney(rawRate),
        source: "DolarApi - Oficial",
        updatedAt: data?.fechaActualizacion ?? data?.fecha ?? new Date().toISOString(),
      };
    } catch (error) {
      return {
        rate: 0,
        source: "No disponible",
        updatedAt: new Date().toISOString(),
        error: error?.message ?? "No se pudo consultar la tasa BCV.",
      };
    }
  },
});

export const myPending = query({
  args: {
    userEmail: v.string(),
  },
  handler: async (ctx, args) => {
    const { email: userEmail } = await requireAuthenticatedEmail(ctx, args.userEmail);
    const rows = await ctx.db
      .query("paymentRequests")
      .withIndex("by_user_created", (q) => q.eq("userEmail", userEmail))
      .order("desc")
      .take(10);
    return rows.find((row) => row.status === "pending") ?? null;
  },
});

export const listForAdmin = query({
  args: {
    adminEmail: v.string(),
    status: v.optional(v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected"), v.literal("all"))),
    startAt: v.optional(v.number()),
    endAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await assertAdmin(ctx, args.adminEmail);
    const status = args.status ?? "pending";
    const rows = status === "all"
      ? await ctx.db.query("paymentRequests")
        .withIndex("by_created", (q) => {
          let range = q;
          if (typeof args.startAt === "number") range = range.gte("createdAt", args.startAt);
          if (typeof args.endAt === "number") range = range.lte("createdAt", args.endAt);
          return range;
        })
        .order("desc")
        .take(500)
      : await ctx.db
        .query("paymentRequests")
        .withIndex("by_status_created", (q) => {
          let range = q.eq("status", status);
          if (typeof args.startAt === "number") range = range.gte("createdAt", args.startAt);
          if (typeof args.endAt === "number") range = range.lte("createdAt", args.endAt);
          return range;
        })
        .order("desc")
        .take(500);
    return await Promise.all(rows.map(async (payment) => {
      const users = await ctx.db.query("users")
        .withIndex("email", (q) => q.eq("email", String(payment.userEmail).trim().toLowerCase()))
        .take(10);
      return { ...payment, careers: [...new Set(users.flatMap((user) => user.careers ?? []))] };
    }));
  },
});

export const pendingCount = query({
  args: {
    adminEmail: v.string(),
  },
  handler: async (ctx, args) => {
    await assertAdmin(ctx, args.adminEmail);
    const rows = await ctx.db
      .query("paymentRequests")
      .withIndex("by_status_created", (q) => q.eq("status", "pending"))
      .take(200);
    return rows.length;
  },
});

export const create = mutation({
  args: {
    userEmail: v.string(),
    userName: v.optional(v.string()),
    plan: v.optional(v.union(v.literal("pro"), v.literal("excellence"))),
    billingPeriod: v.optional(v.union(v.literal("monthly"), v.literal("bimonthly"), v.literal("quarterly"))),
    packageId: v.optional(v.union(v.literal("basic"), v.literal("pro"), v.literal("premium"), v.literal("excellence"), v.literal("master"))),
    amountBs: v.number(),
    bcvRate: v.optional(v.number()),
    payerPhone: v.string(),
    bankCode: v.string(),
    referenceLast4: v.string(),
    basePaymentId: v.optional(v.id("paymentRequests")),
    referralCode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { email: userEmail } = await requireAuthenticatedEmail(ctx, args.userEmail);
    const isPackagePurchase = Boolean(args.packageId);
    if (!isPackagePurchase && (!args.plan || !args.billingPeriod)) throw new Error("Selecciona un paquete válido.");
    const quote = isPackagePurchase
      ? await packageQuoteForUser(ctx, userEmail, args.packageId, args.referralCode)
      : await paymentQuoteForUser(ctx, userEmail, args.plan, args.billingPeriod, args.referralCode);
    if (quote.referralError) throw new Error(quote.referralError);
    const option = quote.option;
    if (!option) throw new Error("No puedes contratar ese período mientras tu plan actual siga activo.");
    const upgradeOffer = !isPackagePurchase && option.basePaymentId ? option : null;
    if (args.basePaymentId && upgradeOffer?.basePaymentId !== args.basePaymentId) {
      throw new Error("Este pago ya no permite la ampliación seleccionada. Cierra el pago y revisa tu plan.");
    }
    if (upgradeOffer && !args.basePaymentId) throw new Error("Tienes una ampliación disponible. Actualiza la página para pagar la diferencia.");
    const amountUsd = option.amountUsd;
    if (!Number.isFinite(amountUsd) || amountUsd < 0) throw new Error("Plan de pago inválido.");
    const isFullyDiscounted = amountUsd === 0;
    if (!isFullyDiscounted && !isVenezuelanPhone(args.payerPhone)) throw new Error("El teléfono debe ser venezolano y tener 11 dígitos.");
    if (!isFullyDiscounted && !/^\d{6}$/.test(args.referenceLast4)) throw new Error("La referencia debe tener exactamente 6 dígitos.");
    if (!Number.isFinite(args.amountBs) || (!isFullyDiscounted && args.amountBs <= 0) || (isFullyDiscounted && args.amountBs !== 0)) {
      throw new Error("El monto en Bs no es válido.");
    }
    const bank = isFullyDiscounted ? ["", "Sin transferencia: descuento total"] : BANKS.find(([code]) => code === args.bankCode);
    if (!bank) throw new Error("Selecciona un banco válido.");
    const activePending = await ctx.db
      .query("paymentRequests")
      .withIndex("by_user_created", (q) => q.eq("userEmail", userEmail))
      .order("desc")
      .take(10);
    if (activePending.some((row) => row.status === "pending")) {
      throw new Error("Ya tienes un pago pendiente por verificar.");
    }

    const now = Date.now();
    return await ctx.db.insert("paymentRequests", {
      userEmail,
      userName: args.userName?.trim() || undefined,
      ...(!isPackagePurchase ? { plan: args.plan, billingPeriod: args.billingPeriod } : {
        packageId: args.packageId,
        sybitsAmount: quote.package.sybits,
        subjectUseAmount: quote.package.subjectUses,
      }),
      amountUsd,
      ...(upgradeOffer ? {
        basePaymentId: upgradeOffer.basePaymentId,
        creditedUsd: upgradeOffer.creditedUsd,
        subscriptionStartAt: upgradeOffer.subscriptionStartAt,
        subscriptionEndAt: upgradeOffer.subscriptionEndAt,
      } : {}),
      ...(option.pendingDiscountConsumedPercent ? {
        priceBeforeDiscountUsd: option.priceBeforeDiscountUsd,
        appliedDiscountPercent: option.pendingDiscountConsumedPercent,
        appliedDiscountToken: option.nextPaymentDiscountToken,
        appliedLegacyDiscountTarget: option.pendingDiscountTarget,
      } : {}),
      ...(option.scopedDiscountConsumedPercent ? {
        priceBeforeDiscountUsd: option.priceBeforeDiscountUsd,
        appliedScopedDiscountPercent: option.scopedDiscountConsumedPercent,
        appliedScopedDiscountToken: option.scopedDiscountToken,
      } : {}),
      ...(quote.referrerEmail ? { referralCode: quote.referralCode, referrerEmail: quote.referrerEmail } : {}),
      ...(quote.referralDiscountPercent ? {
        priceBeforeDiscountUsd: option.priceBeforeDiscountUsd,
        referralDiscountPercent: quote.referralDiscountPercent,
      } : {}),
      bcvRate: normalizeOptionalRate(args.bcvRate),
      amountBs: isFullyDiscounted ? 0 : roundMoney(args.amountBs),
      payerPhone: isFullyDiscounted ? "" : args.payerPhone.trim(),
      bankCode: bank[0],
      bankName: bank[1],
      referenceLast4: isFullyDiscounted ? "" : args.referenceLast4,
      status: "pending",
      createdAt: now,
    });
  },
});

export const approve = mutation({
  args: {
    adminEmail: v.string(),
    paymentId: v.id("paymentRequests"),
  },
  handler: async (ctx, args) => {
    const adminEmail = await assertAdmin(ctx, args.adminEmail);
    const payment = await ctx.db.get(args.paymentId);
    if (!payment) throw new Error("Pago no encontrado.");
    if (payment.status !== "pending") throw new Error("Este pago ya fue resuelto.");

    if (payment.packageId) {
      const pack = tokenPackageById(payment.packageId);
      if (!pack) throw new Error("El paquete de esta solicitud ya no existe.");
      const users = await ctx.db.query("users").withIndex("email", (q) => q.eq("email", payment.userEmail)).collect();
      if (users.length) {
        for (const user of users) {
          const initialSybits = user.plan === "excellence" ? 600 : user.plan === "pro" ? 180 : 15;
          const initialSubjectUses = user.plan === "excellence" ? 25 : user.plan === "pro" ? 7 : 2;
          await ctx.db.patch(user._id, {
            sybitsBalance: Math.max(0, Math.floor(Number(user.sybitsBalance ?? initialSybits))) + pack.sybits,
            sybitsInitializedAt: user.sybitsInitializedAt ?? Date.now(),
            sybitsGrantPlan: user.sybitsGrantPlan ?? "free",
            subjectUseBalance: Math.max(0, Math.floor(Number(user.subjectUseBalance ?? initialSubjectUses))) + pack.subjectUses,
            subjectUsesInitializedAt: user.subjectUsesInitializedAt ?? Date.now(),
            subjectUsesGrantPlan: user.subjectUsesGrantPlan ?? "free",
            ...nextDiscountPatch(user, payment.appliedDiscountPercent, 0, null, payment.appliedScopedDiscountPercent, payment.appliedScopedDiscountToken),
          });
        }
      } else {
        await ctx.db.insert("users", {
          email: payment.userEmail,
          userType: "user",
          plan: "free",
          sybitsBalance: 15 + pack.sybits,
          sybitsInitializedAt: Date.now(),
          sybitsGrantPlan: "free",
          subjectUseBalance: 2 + pack.subjectUses,
          subjectUsesInitializedAt: Date.now(),
          subjectUsesGrantPlan: "free",
          ...nextDiscountPatch(null, payment.appliedDiscountPercent, 0, null, payment.appliedScopedDiscountPercent, payment.appliedScopedDiscountToken),
        });
      }
      if (payment.appliedDiscountPercent) {
        await consumeLegacyReferralDiscount(ctx, payment.userEmail, payment.appliedLegacyDiscountTarget ?? referralTarget(payment));
      }
      const referralRewardGrantedAt = payment.referrerEmail && payment.referrerEmail !== payment.userEmail
        ? await rewardReferrer(ctx, payment) ? Date.now() : undefined
        : undefined;
      await ctx.db.patch(args.paymentId, {
        status: "approved", adminEmail, resolvedAt: Date.now(),
        ...(referralRewardGrantedAt ? { referralRewardGrantedAt } : {}),
      });
      return { ok: true, packageId: payment.packageId, userEmail: payment.userEmail };
    }

    if (payment.basePaymentId) {
      const latest = await latestApproved(ctx, payment.userEmail);
      const latestEnd = latest?.resolvedAt
        ? latest.subscriptionEndAt ?? subscriptionEnd(latest.subscriptionStartAt ?? latest.resolvedAt, latest.billingPeriod)
        : 0;
      if (latest?._id !== payment.basePaymentId || latestEnd <= Date.now() || planRank(latest.plan) > planRank(payment.plan)) {
        throw new Error("El plan cambió después de reportar esta ampliación. Revisa el pago antes de aprobarlo.");
      }
    }
    const activatedAt = payment.subscriptionStartAt ?? Date.now();
    const expiresAt = payment.subscriptionEndAt ?? subscriptionEnd(activatedAt, payment.billingPeriod);

    const users = await ctx.db
      .query("users")
      .withIndex("email", (q) => q.eq("email", payment.userEmail))
      .collect();
    let userIds;
    if (users.length > 0) {
      for (const user of users) {
        await ctx.db.patch(user._id, {
          plan: payment.plan,
          planExpiresAt: expiresAt,
          ...nextDiscountPatch(user, payment.appliedDiscountPercent, 0, null, payment.appliedScopedDiscountPercent, payment.appliedScopedDiscountToken),
        });
      }
      userIds = users.map((user) => user._id);
    } else {
      const userId = await ctx.db.insert("users", {
        email: payment.userEmail,
        userType: "user",
        plan: payment.plan,
        planExpiresAt: expiresAt,
        ...nextDiscountPatch(null, payment.appliedDiscountPercent, 0, null, payment.appliedScopedDiscountPercent, payment.appliedScopedDiscountToken),
      });
      userIds = [userId];
    }
    await schedulePlanExpiration(ctx, userIds, expiresAt);

    if (payment.appliedDiscountPercent) {
      await consumeLegacyReferralDiscount(ctx, payment.userEmail, payment.appliedLegacyDiscountTarget ?? referralTarget(payment));
    }

    const referralRewardGrantedAt = payment.referrerEmail && payment.referrerEmail !== payment.userEmail
      ? await rewardReferrer(ctx, payment) ? Date.now() : undefined
      : undefined;

    await ctx.db.patch(args.paymentId, {
      status: "approved",
      subscriptionStartAt: activatedAt,
      subscriptionEndAt: expiresAt,
      adminEmail,
      resolvedAt: Date.now(),
      ...(referralRewardGrantedAt ? { referralRewardGrantedAt } : {}),
    });
    return { ok: true, plan: payment.plan, userEmail: payment.userEmail };
  },
});

export const reject = mutation({
  args: {
    adminEmail: v.string(),
    paymentId: v.id("paymentRequests"),
  },
  handler: async (ctx, args) => {
    const adminEmail = await assertAdmin(ctx, args.adminEmail);
    const payment = await ctx.db.get(args.paymentId);
    if (!payment) throw new Error("Pago no encontrado.");
    if (payment.status !== "pending") throw new Error("Este pago ya fue resuelto.");
    await ctx.db.patch(args.paymentId, {
      status: "rejected",
      adminEmail,
      resolvedAt: Date.now(),
    });
    return { ok: true };
  },
});

function normalizeEmail(email) {
  return String(email ?? "").trim().toLowerCase();
}

function isVenezuelanPhone(value) {
  return /^0(2\d{2}|4(12|14|16|24|26))\d{7}$/.test(String(value ?? "").trim());
}

function normalizeOptionalRate(value) {
  const rate = Number(value);
  return Number.isFinite(rate) && rate > 0 ? roundMoney(rate) : undefined;
}

function applyAvailableDiscount(options, user, legacyDiscounts) {
  const pendingDiscountPercent = discountBalance(user?.nextPaymentDiscountPercent);
  const discountToken = String(user?.nextPaymentDiscountToken ?? "").trim();
  return Object.fromEntries(Object.entries(options).map(([plan, periods]) => [plan, Object.fromEntries(
    Object.entries(periods).map(([period, option]) => {
      if (!option) return [period, null];
      const planTarget = `package:${plan}`;
      const legacyDiscountPercent = legacyDiscounts[planTarget] ?? 0;
      const scopedDiscount = findScopedDiscount(user, planTarget);
      if ((!legacyDiscountPercent || !pendingDiscountPercent || !discountToken) && !scopedDiscount) return [period, option];
      return [period, {
        ...option,
        pendingDiscountPercent: legacyDiscountPercent && pendingDiscountPercent && discountToken ? legacyDiscountPercent : 0,
        nextPaymentDiscountToken: legacyDiscountPercent && pendingDiscountPercent && discountToken ? discountToken : undefined,
        pendingDiscountTarget: legacyDiscountPercent ? planTarget : undefined,
        scopedDiscountPercent: scopedDiscount?.percent ?? 0,
        scopedDiscountToken: scopedDiscount?.token,
      }];
    }),
  )]));
}

async function paymentQuoteForUser(ctx, userEmail, plan, billingPeriod, rawReferralCode) {
  const option = (await optionsForUser(ctx, userEmail))[plan]?.[billingPeriod];
  if (!option) return { option: null, referralError: null };

  const referral = await resolveReferral(ctx, userEmail, rawReferralCode);
  if (referral.error) return { option, referralError: referral.error };
  const referralDiscountPercent = referral.referrer ? REFERRAL_DISCOUNT_PERCENT : 0;
  const quotedOption = applyTotalDiscount(option, referralDiscountPercent);
  return {
    option: quotedOption,
    referralCode: referral.code,
    referrerEmail: referral.referrerEmail,
    referralDiscountPercent,
    referralError: null,
  };
}

async function packageQuoteForUser(ctx, userEmail, packageId, rawReferralCode) {
  const pack = tokenPackageById(packageId);
  if (!pack || pack.id === "free") return { package: pack, option: null, referralError: null };
  const user = await ctx.db.query("users").withIndex("email", (q) => q.eq("email", userEmail)).first();
  const legacyDiscounts = await legacyReferralDiscounts(ctx, userEmail, user);
  const referral = await resolveReferral(ctx, userEmail, rawReferralCode);
  if (referral.error) return { package: pack, option: null, referralError: referral.error };
  const referralDiscountPercent = referral.referrer ? REFERRAL_DISCOUNT_PERCENT : 0;
  const option = applyPackageDiscount(user, pack, referralDiscountPercent, legacyDiscounts[`package:${pack.id}`] ?? 0);
  return { package: pack, option, referralCode: referral.code, referrerEmail: referral.referrerEmail, referralDiscountPercent, referralError: null };
}

async function resolveReferral(ctx, userEmail, rawReferralCode) {
  let code;
  try {
    code = normalizeReferralCode(rawReferralCode);
  } catch (error) {
    return { error: error.message };
  }
  if (!code) return { code: "", referrer: null, referrerEmail: "", error: null };
  const referrer = await ctx.db
    .query("users")
    .withIndex("by_referral_code", (q) => q.eq("referralCode", code))
    .first();
  if (!referrer) return { error: "El código de referido no existe." };
  const referrerEmail = normalizeEmail(referrer.email);
  if (referrerEmail === userEmail) return { error: "No puedes usar tu propio código de referido." };
  const priorApprovedReferral = await ctx.db
    .query("paymentRequests")
    .withIndex("by_user_referrer_status", (q) => q
      .eq("userEmail", userEmail)
      .eq("referrerEmail", referrerEmail)
      .eq("status", "approved"))
    .first();
  if (priorApprovedReferral) return { error: "Ya usaste este código de referido en un pago aprobado." };
  return { code, referrer, referrerEmail, error: null };
}

function applyTotalDiscount(option, referralDiscountPercent) {
  const pendingDiscountPercent = discountBalance(option.pendingDiscountPercent);
  const scopedDiscountPercent = discountBalance(option.scopedDiscountPercent);
  const pendingTotal = pendingDiscountPercent + scopedDiscountPercent;
  const discountPercent = Math.min(100, pendingTotal + referralDiscountPercent);
  const pendingDiscountConsumedPercent = Math.min(
    pendingDiscountPercent,
    Math.max(0, 100 - referralDiscountPercent),
  );
  const scopedDiscountConsumedPercent = Math.min(
    scopedDiscountPercent,
    Math.max(0, 100 - referralDiscountPercent - pendingDiscountConsumedPercent),
  );
  const totalPendingConsumed = pendingDiscountConsumedPercent + scopedDiscountConsumedPercent;
  return {
    ...option,
    priceBeforeDiscountUsd: option.amountUsd,
    discountPercent,
    pendingDiscountConsumedPercent,
    scopedDiscountConsumedPercent,
    discountSource: referralDiscountPercent && totalPendingConsumed
      ? "combined"
      : referralDiscountPercent
        ? "referral"
        : totalPendingConsumed
          ? "reward"
          : "none",
    amountUsd: roundMoney(option.amountUsd * (1 - discountPercent / 100)),
  };
}

function applyPackageDiscount(user, pack, referralDiscountPercent, legacyDiscountPercent) {
  const scopedDiscount = findScopedDiscount(user, `package:${pack.id}`);
  const target = `package:${pack.id}`;
  return applyTotalDiscount({
    amountUsd: pack.priceUsd,
    pendingDiscountPercent: legacyDiscountPercent && user?.nextPaymentDiscountToken ? legacyDiscountPercent : 0,
    nextPaymentDiscountToken: legacyDiscountPercent && user?.nextPaymentDiscountToken ? user.nextPaymentDiscountToken : undefined,
    pendingDiscountTarget: legacyDiscountPercent ? target : undefined,
    scopedDiscountPercent: scopedDiscount?.percent ?? 0,
    scopedDiscountToken: scopedDiscount?.token,
  }, referralDiscountPercent);
}

function findScopedDiscount(user, target) {
  const targetAliases = target.startsWith("package:")
    ? new Set([target, `subscription:${target.slice("package:".length)}`])
    : new Set([target]);
  const discount = (user?.nextPaymentDiscounts ?? []).find((item) => targetAliases.has(item.target) && discountBalance(item.percent) > 0 && String(item.token ?? "").trim());
  return discount ? { percent: discountBalance(discount.percent), token: discount.token } : null;
}

async function legacyReferralDiscounts(ctx, email, user) {
  let remaining = discountBalance(user?.nextPaymentDiscountPercent);
  if (!remaining) return {};
  const referralPayments = await ctx.db.query("paymentRequests")
    .withIndex("by_referrer_status_resolved", (q) => q.eq("referrerEmail", email).eq("status", "approved"))
    .order("desc")
    .collect();
  const scopedRemaining = {};
  for (const discount of user?.nextPaymentDiscounts ?? []) {
    const target = canonicalReferralTarget(discount.target);
    if (target) scopedRemaining[target] = (scopedRemaining[target] ?? 0) + discountBalance(discount.percent);
  }
  const discounts = {};
  for (const referralPayment of referralPayments) {
    if (!remaining) break;
    if (!referralPayment.referralCode || referralPayment.referralRewardGrantedAt || referralPayment.legacyReferralDiscountConsumedAt) continue;
    const target = referralTarget(referralPayment);
    if (!target) continue;
    if (scopedRemaining[target] >= REFERRAL_DISCOUNT_PERCENT) {
      scopedRemaining[target] -= REFERRAL_DISCOUNT_PERCENT;
      continue;
    }
    const percent = Math.min(REFERRAL_DISCOUNT_PERCENT, remaining);
    discounts[target] = (discounts[target] ?? 0) + percent;
    remaining -= percent;
  }
  return discounts;
}

function canonicalReferralTarget(target) {
  const value = String(target ?? "");
  if (value.startsWith("subscription:")) return `package:${value.slice("subscription:".length)}`;
  return value.startsWith("package:") ? value : null;
}

async function consumeLegacyReferralDiscount(ctx, referrerEmail, target) {
  const user = await ctx.db.query("users").withIndex("email", (q) => q.eq("email", referrerEmail)).first();
  const referralPayments = await ctx.db.query("paymentRequests")
    .withIndex("by_referrer_status_resolved", (q) => q.eq("referrerEmail", referrerEmail).eq("status", "approved"))
    .order("desc")
    .collect();
  const scopedRemaining = {};
  for (const discount of user?.nextPaymentDiscounts ?? []) {
    const scopedTarget = canonicalReferralTarget(discount.target);
    if (scopedTarget) scopedRemaining[scopedTarget] = (scopedRemaining[scopedTarget] ?? 0) + discountBalance(discount.percent);
  }
  for (const payment of referralPayments) {
    if (!payment.referralCode || payment.referralRewardGrantedAt || payment.legacyReferralDiscountConsumedAt) continue;
    const paymentTarget = referralTarget(payment);
    if (!paymentTarget) continue;
    if (scopedRemaining[paymentTarget] >= REFERRAL_DISCOUNT_PERCENT) {
      scopedRemaining[paymentTarget] -= REFERRAL_DISCOUNT_PERCENT;
      continue;
    }
    if (paymentTarget === target) {
      await ctx.db.patch(payment._id, { legacyReferralDiscountConsumedAt: Date.now() });
      return;
    }
  }
}

async function rewardReferrer(ctx, payment) {
  const target = referralTarget(payment);
  if (!target) return;
  const referrer = await ctx.db
    .query("users")
    .withIndex("by_referral_code", (q) => q.eq("referralCode", payment.referralCode))
    .first();
  if (!referrer || normalizeEmail(referrer.email) !== payment.referrerEmail) return false;

  const referrerUsers = await ctx.db
    .query("users")
    .withIndex("email", (q) => q.eq("email", payment.referrerEmail))
    .collect();
  for (const user of referrerUsers) {
    await ctx.db.patch(user._id, nextDiscountPatch(user, null, REFERRAL_DISCOUNT_PERCENT, target));
  }
  return referrerUsers.length > 0;
}

function nextDiscountPatch(user, consumedPercent, rewardPercent, rewardTarget = null, scopedConsumedPercent = 0, scopedToken = null) {
  const currentPercent = discountBalance(user?.nextPaymentDiscountPercent);
  const consumed = Math.min(currentPercent, discountBalance(consumedPercent));
  const reward = discountBalance(rewardPercent);
  let discounts = [...(user?.nextPaymentDiscounts ?? [])];
  if (scopedConsumedPercent && scopedToken) {
    discounts = discounts.flatMap((item) => {
      if (item.token !== scopedToken) return [item];
      const remaining = Math.max(0, discountBalance(item.percent) - discountBalance(scopedConsumedPercent));
      return remaining ? [{ ...item, percent: remaining, token: createDiscountToken() }] : [];
    });
  }
  if (reward && rewardTarget) {
    const existing = discounts.find((item) => item.target === rewardTarget);
    discounts = existing
      ? discounts.map((item) => item === existing ? { ...item, percent: discountBalance(item.percent) + reward, token: createDiscountToken() } : item)
      : [...discounts, { target: rewardTarget, percent: reward, token: createDiscountToken() }];
  }
  return {
    nextPaymentDiscountPercent: currentPercent - consumed + (rewardTarget ? 0 : reward),
    nextPaymentDiscountToken: createDiscountToken(),
    nextPaymentDiscounts: discounts,
  };
}

function referralTarget(payment) {
  if (!payment) return null;
  if (payment.packageId) return `package:${payment.packageId}`;
  return payment.plan ? `package:${payment.plan}` : null;
}

function discountBalance(value) {
  const percent = Number(value);
  return Number.isFinite(percent) && percent > 0 ? percent : 0;
}

function createDiscountToken() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function normalizeReferralCode(value) {
  const code = String(value ?? "").trim().toUpperCase();
  if (!code) return "";
  if (!/^[A-Z0-9]{8}$/.test(code)) throw new Error("El código de referido debe tener 8 caracteres.");
  return code;
}

function planRank(plan) {
  return ({ free: 0, pro: 1, excellence: 2 })[plan] ?? -1;
}

function roundMoney(value) {
  return Math.round(Number(value) * 100) / 100;
}
