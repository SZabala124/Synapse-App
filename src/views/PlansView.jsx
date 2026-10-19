import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { TOKEN_PACKAGES } from "../../convex/paymentPricing";
import { matchesFuzzySearch } from "../utils/fuzzySearch";
import sybitsIconUrl from "../../Sybits.svg";

const PAYMENT_TARGET = {
  nationalId: "31460195",
  phone: "04242327486",
  displayPhone: "0424-2327486",
  bank: "Provincial (0108)",
};

const PACKAGE_COPY = {
  free: {
    badge: "Saldo inicial",
  },
  basic: {
    badge: "Para empezar",
  },
  pro: {
    badge: "Más elegido",
  },
  premium: {
    badge: "Más saldo para estudiar",
  },
  excellence: {
    badge: "Para uso frecuente",
  },
  master: {
    badge: "Mayor saldo",
  },
};

export function PlansView({ currentUser, isAdmin = false, pendingPayment = null }) {
  const [detailsPlan, setDetailsPlan] = useState(null);
  const [paymentDraft, setPaymentDraft] = useState(null);
  const [discountNoticeDraft, setDiscountNoticeDraft] = useState(null);
  const profile = useQuery(api.users.getProfile, isAdmin ? "skip" : { email: currentUser.email });
  const packageDiscounts = useQuery(api.payments.packageDiscounts, isAdmin ? "skip" : { userEmail: currentUser.email });
  const entitlements = useQuery(api.users.getEntitlements, isAdmin ? "skip" : { email: currentUser.email });
  const isCollaborator = !isAdmin && (entitlements?.isCollaborator || profile?.userType === "collaborator");
  const isLibre = !isAdmin && (entitlements?.isLibre || profile?.userType === "libre");
  const packages = TOKEN_PACKAGES.map((item) => ({ ...item, ...PACKAGE_COPY[item.id] }));
  const sybitsBalance = entitlements?.sybitsBalance ?? currentUser.sybitsBalance;
  const subjectUseBalance = entitlements?.subjectUseBalance ?? currentUser.subjectUseBalance;

  function openPayment(packageDraft) {
    const availableDiscountPercent = discountForPackage(packageDiscounts, packageDraft.package.id);
    if (availableDiscountPercent > 0) {
      setDiscountNoticeDraft(packageDraft);
      return;
    }
    setPaymentDraft(packageDraft);
  }

  return (
    <section className="workspace plans-workspace">
      <div className="workspace-header plans-header">
        <div className="materials-heading-copy">
          <p className="eyebrow">Paquetes Synapse</p>
          <h1>Elige tu paquete de Sybits</h1>
        </div>
        <div className="plans-current-card">
          {isCollaborator ? <><span>Tipo de usuario</span><strong>Colaborador</strong><div className="plans-sybits-total"><img src={sybitsIconUrl} alt="" aria-hidden="true" /><strong>Ilimitados Sybits</strong></div><small>Usos de seguimiento ilimitados</small></> : <><span>Tu saldo</span>
          {isAdmin ? <strong>Admin</strong> : (
            <div className="plans-sybits-total">
              <img src={sybitsIconUrl} alt="" aria-hidden="true" />
              <strong>{isLibre ? "Ilimitados" : sybitsBalance ?? "…"} Sybits</strong>
            </div>
          )}
          {!isAdmin && <small>{isLibre ? "Usos de seguimiento ilimitados" : `${subjectUseBalance ?? "…"} usos de seguimiento de materias`}</small>}
          {pendingPayment && <small>Pago pendiente de verificación</small>}</>}
        </div>
      </div>

      {isCollaborator ? (
        <section className="plans-collaborator-notice" aria-live="polite">
          <p className="eyebrow">Acceso incluido</p>
          <h2>Como colaborador, no necesitas comprar Sybits</h2>
          <p>Tienes Sybits y usos de seguimiento ilimitados, además de acceso a materiales Pro y herramientas.</p>
        </section>
      ) : <section className="plans-grid" aria-label="Planes disponibles">
        {packages.map((plan) => (
          <article className={plan.id === "pro" ? "plan-card is-highlighted" : "plan-card"} key={plan.id}>
            <div className="plan-card-head">
              <span className="format-pill">{plan.badge}</span>
              <h2>{plan.name}</h2>
            </div>
            <div className="plan-price-row package-price-row">
              <div>
                <span>Pago único</span>
                <strong>{formatUsd(plan.priceUsd)}</strong>
              </div>
              <div>
                <span>Sybits</span>
                <strong>{plan.sybits.toLocaleString("es-VE")}</strong>
              </div>
              <div>
                <span>Seguimiento de materias</span>
                <strong>{plan.subjectUses}</strong>
              </div>
            </div>
            <div className="plan-payment-actions">
              <div className="plan-action-group">
                <button
                  className="primary-action plan-action"
                  type="button"
                  onClick={() => setDetailsPlan(plan)}
                  aria-label={`Ver detalles del paquete ${plan.name}`}
                >
                  Ver detalles
                </button>
              </div>
              {plan.id !== "free" && discountForPackage(packageDiscounts, plan.id) > 0 && (
                <p className="plan-discount-notice">
                  Tienes {discountForPackage(packageDiscounts, plan.id)}% disponible para este paquete.
                </p>
              )}
            </div>
          </article>
        ))}
      </section>}

      {detailsPlan && createPortal(
        <PlanDetailsModal
          plan={detailsPlan}
          isAdmin={isAdmin}
          hasPendingPayment={Boolean(pendingPayment)}
          onClose={() => setDetailsPlan(null)}
          onContinue={() => {
            const selectedPlan = detailsPlan;
            setDetailsPlan(null);
            openPayment({ package: selectedPlan });
          }}
        />,
        document.body,
      )}

      {pendingPayment && (
        <section className="payment-pending-banner">
          <div>
            <p className="eyebrow">Pago pendiente</p>
            <h2>{packageLabel(pendingPayment.packageId)} · paquete de Sybits</h2>
            <p>Tu reporte fue enviado. Al aprobarlo, añadiremos sus Sybits y usos de seguimiento a tus saldos.</p>
          </div>
          <strong>Bs {formatBs(pendingPayment.amountBs)}</strong>
        </section>
      )}

      {paymentDraft && createPortal(
        <PaymentMobileModal
          currentUser={currentUser}
          draft={paymentDraft}
          onClose={() => setPaymentDraft(null)}
        />,
        document.body,
      )}
      {discountNoticeDraft && createPortal(
        <PaymentDiscountNoticeModal
          discountPercent={discountForPackage(packageDiscounts, discountNoticeDraft.package.id)}
          draft={discountNoticeDraft}
          onClose={() => setDiscountNoticeDraft(null)}
          onContinue={() => {
            setPaymentDraft(discountNoticeDraft);
            setDiscountNoticeDraft(null);
          }}
        />,
        document.body,
      )}
    </section>
  );
}

function PlanDetailsModal({ plan, isAdmin, hasPendingPayment, onClose, onContinue }) {
  const materials = Math.floor(plan.sybits / 15);
  const tools = Math.floor(plan.sybits / 30);
  const isFree = plan.priceUsd === 0;

  return (
    <div
      className="course-detail-overlay payment-mobile-overlay is-visible"
      role="dialog"
      aria-modal="true"
      aria-labelledby="plan-details-title"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section className="course-detail-modal plan-details-modal">
        <header>
          <div>
            <p className="eyebrow">Detalles del paquete</p>
            <h2 id="plan-details-title">Plan {plan.name}</h2>
            <span>Pago único · {formatUsd(plan.priceUsd)}</span>
          </div>
          <button className="quiet-button" type="button" onClick={onClose}>Cerrar</button>
        </header>
        <div className="plan-details-content">
          <div className="plan-details-stats">
            <div><span>Sybits</span><strong>{plan.sybits.toLocaleString("es-VE")}</strong></div>
            <div><span>Seguimiento de materias</span><strong>{plan.subjectUses} usos</strong></div>
          </div>
          <ul className="plan-details-list">
            {isFree && <li>Materiales gratis disponibles</li>}
            <li>Alcanza para {materials} materiales Pro</li>
            <li>Alcanza para {tools} herramientas</li>
            <li>Los Sybits y usos de seguimiento se acumulan; los Sybits no vencen.</li>
            {isAdmin ? <li>Acceso a todos los materiales.</li> : <li>Hasta 8 materias visibles por trimestre.</li>}
            {!isFree && <li>Compra única; un administrador verificará el pago móvil.</li>}
          </ul>
          <div className="payment-modal-actions">
            <button className="secondary-action" type="button" onClick={onClose}>Volver a los planes</button>
            {isFree ? (
              <button className="primary-action" type="button" onClick={onClose}>Incluido</button>
            ) : (
              <button className="primary-action" type="button" disabled={isAdmin || hasPendingPayment} onClick={onContinue}>
                {hasPendingPayment ? "Pago pendiente" : isAdmin ? "Solo para usuarios" : `Continuar al pago · ${formatUsd(plan.priceUsd)}`}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function PaymentDiscountNoticeModal({ discountPercent, draft, onClose, onContinue }) {
  return (
    <div className="course-detail-overlay payment-mobile-overlay is-visible" role="dialog" aria-modal="true" aria-labelledby="payment-discount-title">
      <section className="course-detail-modal payment-mobile-modal payment-discount-modal">
        <header>
          <div>
            <p className="eyebrow">Descuento disponible</p>
            <h2 id="payment-discount-title">Tienes {discountPercent}% para usar</h2>
            <span>{draft.package.name} · {draft.package.sybits.toLocaleString("es-VE")} Sybits</span>
          </div>
          <button className="quiet-button" type="button" onClick={onClose}>Cerrar</button>
        </header>
        <div className="payment-discount-panel">
          <p>Este descuento se aplicará automáticamente al monto del paquete {draft.package.name}.</p>
          <small>En una compra se usa hasta 100%; cualquier porcentaje restante quedará disponible para tu próximo pago.</small>
          <div className="payment-modal-actions">
            <button className="secondary-action" type="button" onClick={onClose}>Cancelar</button>
            <button className="primary-action" type="button" onClick={onContinue}>Ver monto y datos de pago</button>
          </div>
        </div>
      </section>
    </div>
  );
}

function PaymentMobileModal({ currentUser, draft, onClose }) {
  const banks = useQuery(api.payments.banks, {}) ?? [];
  const getBcvRate = useAction(api.payments.getBcvRate);
  const createPayment = useMutation(api.payments.create);
  const [step, setStep] = useState("intro");
  const [rateInfo, setRateInfo] = useState({ status: "loading", rate: 0, source: "" });
  const [form, setForm] = useState({
    amountBs: "",
    payerPhone: currentUser?.phone ?? "",
    bankCode: "0105",
    referenceLast4: "",
    referralCode: "",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const previousHtmlOverflow = html.style.overflow;
    const previousBodyOverflow = body.style.overflow;
    const previousBodyPadding = body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - html.clientWidth;

    html.classList.add("payment-modal-open");
    body.classList.add("payment-modal-open");
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    if (scrollbarWidth > 0) body.style.paddingRight = `${scrollbarWidth}px`;

    return () => {
      html.classList.remove("payment-modal-open");
      body.classList.remove("payment-modal-open");
      html.style.overflow = previousHtmlOverflow;
      body.style.overflow = previousBodyOverflow;
      body.style.paddingRight = previousBodyPadding;
    };
  }, []);

  const quote = useQuery(api.payments.packageQuote, {
    userEmail: currentUser.email,
    packageId: draft.package.id,
    referralCode: form.referralCode.length === 8 ? form.referralCode : "",
  });
  const quotedDraft = quote?.option ?? { amountUsd: draft.package.priceUsd };
  const referralError = form.referralCode && form.referralCode.length < 8
    ? "El código de referido debe tener 8 caracteres."
    : quote?.referralError ?? "";
  const expectedBs = rateInfo.rate ? roundMoney(quotedDraft.amountUsd * rateInfo.rate) : 0;
  const isFullyDiscounted = quotedDraft.amountUsd === 0;

  useEffect(() => {
    let cancelled = false;
    setRateInfo({ status: "loading", rate: 0, source: "" });
    getBcvRate({})
      .then((result) => {
        if (cancelled) return;
        setRateInfo({
          status: result?.rate ? "ready" : "error",
          rate: result?.rate ?? 0,
          source: result?.source ?? "",
          updatedAt: result?.updatedAt,
          error: result?.error,
        });
        if (result?.rate) {
          setForm((current) => ({ ...current, amountBs: String(roundMoney(quotedDraft.amountUsd * result.rate).toFixed(2)) }));
        }
      })
      .catch((rateError) => {
        if (!cancelled) setRateInfo({ status: "error", rate: 0, source: "", error: rateError?.message });
      });
    return () => {
      cancelled = true;
    };
  }, [quotedDraft.amountUsd, getBcvRate]);

  async function submitPayment(event) {
    event.preventDefault();
    setError("");
    const validation = validatePaymentForm(form, isFullyDiscounted);
    if (validation) {
      setError(validation);
      return;
    }
    setBusy(true);
    try {
      await createPayment({
        userEmail: currentUser.email,
        userName: [currentUser.firstName, currentUser.lastName].filter(Boolean).join(" "),
        packageId: draft.package.id,
        amountBs: isFullyDiscounted ? 0 : parseMoney(form.amountBs),
        bcvRate: rateInfo.rate || undefined,
        payerPhone: isFullyDiscounted ? "" : form.payerPhone,
        bankCode: isFullyDiscounted ? "" : form.bankCode,
        referenceLast4: isFullyDiscounted ? "" : form.referenceLast4,
        referralCode: form.referralCode,
      });
      setSuccess(true);
      window.setTimeout(() => {
        onClose();
        window.location.hash = "profile";
      }, 1600);
    } catch (paymentError) {
      setError(paymentError?.message ?? "No se pudo registrar el pago.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="course-detail-overlay payment-mobile-overlay is-visible" role="dialog" aria-modal="true">
      <section className={`course-detail-modal payment-mobile-modal ${step === "intro" ? "is-intro" : "is-confirm"}`}>
        <header>
          <div>
            <p className="eyebrow">Pago móvil</p>
            <h2>{draft.package.name}</h2>
            <div className="payment-package-summary">
              <span>{draft.package.sybits.toLocaleString("es-VE")} Sybits</span>
              <span>{draft.package.subjectUses} usos de seguimiento</span>
              <span>{formatUsd(quotedDraft.amountUsd)} a pagar</span>
            </div>
          </div>
          <button className="quiet-button" type="button" onClick={onClose} disabled={busy}>Cerrar</button>
        </header>

        {success ? (
          <div className="payment-success-panel">
            <strong>Pago reportado con éxito</strong>
            <p>Tu solicitud quedó pendiente de verificación. Te llevaremos al perfil.</p>
          </div>
        ) : (
          <div className={`payment-mobile-body ${step === "intro" ? "is-intro" : "is-confirm"}`}>
            {step === "intro" ? (
              <>
                <div className="payment-rate-card">
                  <span>Monto del paquete en USD</span>
                  <div className="payment-usd-prices">
                    {quotedDraft.discountPercent > 0 && (
                      <del>{formatUsd(quotedDraft.priceBeforeDiscountUsd ?? draft.package.priceUsd)}</del>
                    )}
                    <strong className="payment-usd-amount">{formatUsd(quotedDraft.amountUsd)}</strong>
                  </div>
                  <p>Pago único. Los Sybits y usos se suman a tu saldo al aprobarse el pago.</p>
                  {quotedDraft.discountPercent > 0 ? (
                    <p>
                      {quotedDraft.discountSource === "referral"
                        ? `Incluye ${quotedDraft.discountPercent}% de descuento por el código de referido.`
                        : `Incluye ${quotedDraft.discountPercent}% de descuento disponible para este pago.`}
                    </p>
                  ) : (
                    <p>Sin descuentos aplicados.</p>
                  )}
                  {rateInfo.status === "loading" && <p>Consultando tasa BCV...</p>}
                  {rateInfo.status === "ready" && (
                    <div className="payment-bs-total">
                      <div>
                        <span>Total a pagar en bolívares</span>
                        <strong>Bs {formatBs(expectedBs)}</strong>
                      </div>
                      <small>Tasa BCV: Bs {formatBs(rateInfo.rate)} por USD</small>
                    </div>
                  )}
                  {rateInfo.status === "error" && (
                    <p>No se pudo consultar la tasa automáticamente. Puedes confirmar el monto en bolívares manualmente.</p>
                  )}
                </div>
                {isFullyDiscounted ? (
                  <div className="payment-transfer-card">
                    <p className="payment-section-title">Descuento total aplicado</p>
                    <p>No necesitas realizar una transferencia. Envía la solicitud para que el administrador añada el paquete a tus saldos.</p>
                  </div>
                ) : (
                  <div className="payment-transfer-card">
                    <p className="payment-section-title">Datos para pago móvil</p>
                    <dl>
                      <div><dt>C.I.</dt><dd>{PAYMENT_TARGET.nationalId}</dd></div>
                      <div><dt>Teléfono</dt><dd>{PAYMENT_TARGET.displayPhone}</dd></div>
                      <div><dt>Banco</dt><dd>{PAYMENT_TARGET.bank}</dd></div>
                    </dl>
                  </div>
                )}
                <label className="payment-referral-field">
                  Código de Referido <small>(opcional)</small>
                  <input
                    value={form.referralCode}
                    inputMode="text"
                    maxLength={8}
                    onChange={(event) => updatePaymentField(setForm, "referralCode", event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))}
                    placeholder="ABCD1234"
                  />
                  {referralError && <span className="payment-referral-error">{referralError}</span>}
                </label>
                <div className="payment-modal-actions">
                  <button className="secondary-action" type="button" onClick={onClose}>Cancelar</button>
                  <button className="primary-action" type="button" disabled={!quote || Boolean(referralError)} onClick={() => setStep("confirm")}>Confirmar pago</button>
                </div>
              </>
            ) : (
              <form className="payment-confirm-form" onSubmit={submitPayment}>
                <p className="payment-section-title">{isFullyDiscounted ? "Confirma la compra de tu paquete" : "Confirma los datos de tu transferencia"}</p>
                {isFullyDiscounted ? <p>La solicitud se enviará sin pago móvil porque tu descuento acumulado cubre el 100%.</p> : <>
                  <label>
                    Monto exacto en Bs
                    <input
                      value={form.amountBs}
                      inputMode="decimal"
                      onChange={(event) => updatePaymentField(setForm, "amountBs", event.target.value)}
                      placeholder="0.00"
                      required
                    />
                  </label>
                  <label>
                    Teléfono emisor
                    <input
                      value={form.payerPhone}
                      inputMode="numeric"
                      maxLength={11}
                      onChange={(event) => updatePaymentField(setForm, "payerPhone", event.target.value.replace(/\D/g, "").slice(0, 11))}
                      placeholder="04121234567"
                      required
                    />
                  </label>
                  <label>
                    Banco emisor
                    <BankSelect
                      banks={banks}
                      value={form.bankCode}
                      onChange={(nextBankCode) => updatePaymentField(setForm, "bankCode", nextBankCode)}
                    />
                  </label>
                  <label>
                    Últimos 6 dígitos de la referencia
                    <input
                      value={form.referenceLast4}
                      inputMode="numeric"
                      maxLength={6}
                      onChange={(event) => updatePaymentField(setForm, "referenceLast4", event.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="123456"
                      required
                    />
                  </label>
                </>}
                {error && <p className="auth-error">{error}</p>}
                <div className="payment-modal-actions">
                  <button className="secondary-action" type="button" onClick={() => setStep("intro")} disabled={busy}>Volver</button>
                  <button className="primary-action" type="submit" disabled={busy}>{busy ? "Enviando..." : "Confirmar pago"}</button>
                </div>
              </form>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function BankSelect({ banks, value, onChange }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selected = banks.find((bank) => bank.code === value) ?? banks[0] ?? { code: value, label: "Selecciona un banco" };
  const filteredBanks = useMemo(() => {
    return banks.filter((bank) => matchesFuzzySearch(search, [bank.label, bank.code]));
  }, [banks, search]);

  function selectBank(bankCode) {
    onChange?.(bankCode);
    setSearch("");
    setOpen(false);
  }

  return (
    <div className={open ? "custom-select payment-bank-select is-open" : "custom-select payment-bank-select"}>
      <button
        className="custom-select-trigger"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Seleccionar banco emisor"
        onClick={() => {
          setSearch("");
          setOpen((current) => !current);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) setOpen(false);
        }}
      >
        <span className="custom-select-label">{selected?.label}</span>
        <span className="custom-select-chevron" aria-hidden="true" />
      </button>
      {open && (
        <div className="custom-select-menu" role="listbox" tabIndex={-1} aria-label="Bancos venezolanos">
          <div className="custom-select-search" role="presentation">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar banco..."
              aria-label="Buscar banco"
              autoFocus
              onClick={(event) => event.stopPropagation()}
            />
          </div>
          <div className="custom-select-options">
          {filteredBanks.map((bank) => (
            <button
              className={bank.code === selected?.code ? "custom-select-option is-selected" : "custom-select-option"}
              type="button"
              role="option"
              aria-selected={bank.code === selected?.code}
              key={bank.code}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => selectBank(bank.code)}
            >
              <span className="custom-select-label">{bank.label}</span>
            </button>
          ))}
          {filteredBanks.length === 0 && <div className="custom-select-empty">No hay bancos con ese nombre o código.</div>}
          </div>
        </div>
      )}
    </div>
  );
}


function updatePaymentField(setForm, field, value) {
  setForm((current) => ({ ...current, [field]: value }));
}

function validatePaymentForm(form, isFullyDiscounted = false) {
  if (isFullyDiscounted) return "";
  if (!/^\d+([.,]\d{1,2})?$/.test(form.amountBs.trim())) return "El monto debe ser numerico y puede tener hasta 2 decimales.";
  if (!/^0(2\d{2}|4(12|14|16|24|26))\d{7}$/.test(form.payerPhone.trim())) return "El teléfono debe ser venezolano y tener 11 dígitos.";
  if (!form.bankCode) return "Selecciona el banco emisor.";
  if (!/^\d{6}$/.test(form.referenceLast4.trim())) return "La referencia debe tener exactamente 6 dígitos.";
  return "";
}

function parseMoney(value) {
  return roundMoney(Number(String(value).replace(",", ".")));
}

function roundMoney(value) {
  return Math.round(Number(value) * 100) / 100;
}

function formatUsd(value) {
  const amount = Number(value ?? 0);
  return `$${amount.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatBs(value) {
  return Number(value ?? 0).toLocaleString("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function planLabel(plan) {
  if (plan === "pro") return "Pro";
  if (plan === "excellence") return "Excellence";
  return "Gratis";
}

function packageLabel(packageId) {
  const packageName = TOKEN_PACKAGES.find((item) => item.id === packageId)?.name;
  if (packageName) return packageName;
  if (packageId === "pro" || packageId === "excellence") return planLabel(packageId);
  return "Paquete";
}

function discountForPackage(discounts, packageId) {
  return Math.max(0, Number(discounts?.[packageId]) || 0);
}
