import { useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

const statusOptions = [
  { value: "pending", label: "Pendientes" },
  { value: "approved", label: "Aprobados" },
  { value: "rejected", label: "Rechazados" },
  { value: "all", label: "Todos" },
];

const packageOptions = [
  { value: "all", label: "Todos los paquetes" },
  { value: "package:basic", label: "Basic" },
  { value: "package:pro", label: "Pro" },
  { value: "package:premium", label: "Premium" },
  { value: "package:excellence", label: "Excellence" },
  { value: "package:master", label: "Master" },
  { value: "subscription:pro", label: "Suscripción Pro (anterior)" },
  { value: "subscription:excellence", label: "Suscripción Excellence (anterior)" },
];

const careerOptions = [
  { value: "all", label: "Todas las carreras" },
  { value: "sistemas", label: "Sistemas" },
  { value: "civil", label: "Civil" },
  { value: "mecanica", label: "Mecánica" },
  { value: "electrica", label: "Eléctrica" },
  { value: "produccion", label: "Producción" },
  { value: "quimica", label: "Química" },
  { value: "psicologia", label: "Psicología" },
  { value: "idiomas", label: "Idiomas Modernos" },
  { value: "estudios-internacionales", label: "Estudios Internacionales" },
  { value: "economia-empresarial", label: "Economía Empresarial" },
  { value: "contaduria-publica", label: "Contaduría Pública" },
];

export function PaymentsView({ adminEmail }) {
  const [status, setStatus] = useState("pending");
  const [career, setCareer] = useState("all");
  const [packageType, setPackageType] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [confirming, setConfirming] = useState(null);
  const users = useQuery(api.users.listForAdmin, { adminEmail }) ?? [];
  const startAt = localDateStart(dateFrom);
  const endAt = localDateEnd(dateTo);
  const payments = useQuery(api.payments.listForAdmin, { adminEmail, status }) ?? [];
  const approvedPayments = useQuery(api.payments.listForAdmin, { adminEmail, status: "approved" }) ?? [];
  const approvePayment = useMutation(api.payments.approve);
  const rejectPayment = useMutation(api.payments.reject);
  const usersByEmail = new Map();
  for (const user of users) {
    const email = String(user.email ?? "").trim().toLowerCase();
    if (!email) continue;
    usersByEmail.set(email, [...new Set([...(usersByEmail.get(email) ?? []), ...(user.careers ?? [])])]);
  }
  const withCurrentCareers = (payment) => {
    const email = String(payment.userEmail ?? "").trim().toLowerCase();
    const profileCareers = usersByEmail.get(email);
    return { ...payment, careers: profileCareers ?? payment.careers ?? [] };
  };
  const filteredPayments = payments.map(withCurrentCareers)
    .filter((payment) => matchesPaymentDateRange(payment, startAt, endAt))
    .filter((payment) => matchesPaymentFilters(payment, career, packageType));
  const filteredApprovedPayments = approvedPayments.map(withCurrentCareers)
    .filter((payment) => matchesPaymentDateRange(payment, startAt, endAt))
    .filter((payment) => matchesPaymentFilters(payment, career, packageType));
  const paidUserCount = new Set(filteredApprovedPayments.map((payment) => payment.userEmail.toLowerCase())).size;

  async function resolvePayment(action, payment) {
    if (action === "approve") {
      await approvePayment({ adminEmail, paymentId: payment._id });
    } else {
      await rejectPayment({ adminEmail, paymentId: payment._id });
    }
    setConfirming(null);
  }

  return (
    <section className="workspace payments-workspace">
      <div className="workspace-header payments-header">
        <div className="materials-heading-copy">
          <p className="eyebrow">Administración</p>
          <h1>Pagos</h1>
          <p>Verifica los pagos móviles. Al aprobar un paquete, sus Sybits y usos se suman al saldo del usuario.</p>
        </div>
      </div>

      <div className="payments-analytics-filters">
        <div className="payments-filter">
          <span>Estado</span>
          <PaymentStatusSelect value={status} onChange={setStatus} />
        </div>
        <PaymentFilterSelect label="Carrera" value={career} onChange={setCareer} options={careerOptions} />
        <PaymentFilterSelect label="Paquete" value={packageType} onChange={setPackageType} options={packageOptions} />
        <label className="payments-filter payments-date-filter"><span>Desde</span><input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} /></label>
        <label className="payments-filter payments-date-filter"><span>Hasta</span><input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} /></label>
      </div>

      <section className="payments-analytics-summary" aria-live="polite">
        <div><span>Usuarios con pago aprobado</span><strong>{paidUserCount}</strong></div>
        <div><span>Pagos aprobados en el filtro</span><strong>{filteredApprovedPayments.length}</strong></div>
        <p>La carrera corresponde a la selección actual del perfil de cada usuario.</p>
      </section>

      <section className="payments-list" aria-label="Solicitudes de pago">
        {filteredPayments.length === 0 && (
          <article className="material-empty-state">
            <h3>No hay pagos con este filtro</h3>
            <p>Cuando un usuario reporte un pago móvil, aparecerá aquí para revisión.</p>
          </article>
        )}
        {filteredPayments.map((payment) => (
          <article className="payment-admin-card" key={payment._id}>
            <div className="payment-admin-main">
              <div>
                <span className={payment.status === "pending" ? "payment-status is-pending" : `payment-status is-${payment.status}`}>
                  {statusLabel(payment.status)}
                </span>
                <h2>{payment.packageId ? `${packageLabel(payment.packageId)} · paquete` : `${planLabel(payment.plan)} · ${payment.billingPeriod === "bimonthly" ? "Bimensual" : payment.billingPeriod === "quarterly" ? "Trimestral" : "Mensual"}`}</h2>
                <p>{payment.userName || payment.userEmail}</p>
              </div>
              <strong>Bs {formatBs(payment.amountBs)}</strong>
            </div>
            <dl className="payment-admin-details">
              <div><dt>Fecha y hora</dt><dd>{formatDateTime(payment.createdAt)}</dd></div>
              <div><dt>Correo</dt><dd>{payment.userEmail}</dd></div>
              <div><dt>Carrera</dt><dd>{formatCareers(payment.careers)}</dd></div>
              <div><dt>Monto USD</dt><dd>${payment.amountUsd}</dd></div>
              {payment.packageId && <div><dt>Saldo a añadir</dt><dd>{payment.sybitsAmount} Sybits · {payment.subjectUseAmount} usos de seguimiento</dd></div>}
              {payment.basePaymentId && <div><dt>Cambio o ampliación de plan</dt><dd>Abonado: ${payment.creditedUsd} · Diferencia: ${payment.amountUsd}</dd></div>}
              {payment.appliedDiscountPercent && <div><dt>Descuento aplicado</dt><dd>{payment.appliedDiscountPercent}% · Antes: ${payment.priceBeforeDiscountUsd}</dd></div>}
              {payment.referralDiscountPercent && <div><dt>Descuento por referido</dt><dd>{payment.referralDiscountPercent}% · Antes: ${payment.priceBeforeDiscountUsd}</dd></div>}
              {payment.referralCode && <div><dt>Código de referido</dt><dd>{payment.referralCode}</dd></div>}
              <div><dt>Tasa BCV</dt><dd>{payment.bcvRate ? `Bs ${formatBs(payment.bcvRate)}` : "No registrada"}</dd></div>
                <div><dt>Teléfono</dt><dd>{payment.payerPhone}</dd></div>
              <div><dt>Banco</dt><dd>{payment.bankName} ({payment.bankCode})</dd></div>
              <div><dt>Referencia</dt><dd>**** {payment.referenceLast4}</dd></div>
              {payment.resolvedAt && <div><dt>Resuelto</dt><dd>{formatDateTime(payment.resolvedAt)}</dd></div>}
            </dl>
            {payment.status === "pending" && (
              <div className="payment-admin-actions">
                <button className="secondary-action" type="button" onClick={() => setConfirming({ action: "reject", payment })}>
                  Rechazar
                </button>
                <button className="primary-action" type="button" onClick={() => setConfirming({ action: "approve", payment })}>
                  Aceptar pago
                </button>
              </div>
            )}
          </article>
        ))}
      </section>

      {confirming && (
        <PaymentResolveModal
          data={confirming}
          onCancel={() => setConfirming(null)}
          onConfirm={() => resolvePayment(confirming.action, confirming.payment)}
        />
      )}
    </section>
  );
}

function PaymentStatusSelect({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const selected = statusOptions.find((option) => option.value === value) ?? statusOptions[0];

  function selectStatus(nextValue) {
    onChange?.(nextValue);
    setOpen(false);
  }

  return (
    <div className={open ? "custom-select payment-status-select is-open" : "custom-select payment-status-select"}>
      <button
        className="custom-select-trigger"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Filtrar pagos por estado"
        onClick={() => setOpen((current) => !current)}
        onBlur={(event) => {
          if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) setOpen(false);
        }}
      >
        <span className="custom-select-label">{selected.label}</span>
        <span className="custom-select-chevron" aria-hidden="true" />
      </button>
      {open && (
        <div className="custom-select-menu" role="listbox" tabIndex={-1} aria-label="Estados de pago">
          {statusOptions.map((option) => (
            <button
              className={option.value === selected.value ? "custom-select-option is-selected" : "custom-select-option"}
              type="button"
              role="option"
              aria-selected={option.value === selected.value}
              key={option.value}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => selectStatus(option.value)}
            >
              <span className="custom-select-label">{option.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PaymentFilterSelect({ label, value, onChange, options }) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value) ?? options[0];
  return (
    <div className="payments-filter">
      <span>{label}</span>
      <div className={open ? "custom-select is-open" : "custom-select"}>
        <button
          className="custom-select-trigger"
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`Filtrar pagos por ${label.toLowerCase()}`}
          onClick={() => setOpen((current) => !current)}
          onBlur={(event) => {
            if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) setOpen(false);
          }}
        >
          <span className="custom-select-label">{selected.label}</span>
          <span className="custom-select-chevron" aria-hidden="true" />
        </button>
        {open && <div className="custom-select-menu" role="listbox" aria-label={`Opciones de ${label.toLowerCase()}`}>
          {options.map((option) => <button
            className={option.value === value ? "custom-select-option is-selected" : "custom-select-option"}
            type="button"
            role="option"
            aria-selected={option.value === value}
            key={option.value}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => { onChange(option.value); setOpen(false); }}
          ><span className="custom-select-label">{option.label}</span></button>)}
        </div>}
      </div>
    </div>
  );
}

function PaymentResolveModal({ data, onCancel, onConfirm }) {
  const [busy, setBusy] = useState(false);
  const isApproval = data.action === "approve";

  async function handleConfirm() {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  }

  return createPortal((
    <div className="course-detail-overlay is-visible" role="dialog" aria-modal="true">
      <section className="course-detail-modal payment-resolve-modal">
        <header>
          <div>
            <p className="eyebrow">Confirmación requerida</p>
            <h2>{isApproval ? "Aceptar pago" : "Rechazar pago"}</h2>
            <span>{data.payment.userEmail}</span>
          </div>
        </header>
        <div className="course-detail-body">
          <p>
            {isApproval
              ? data.payment.packageId
                ? `Esto añadirá ${data.payment.sybitsAmount} Sybits y ${data.payment.subjectUseAmount} usos de seguimiento al saldo del usuario.`
                : `Esto activara el plan ${planLabel(data.payment.plan)} para el usuario.`
              : data.payment.packageId
                ? "Esto marcará la solicitud como rechazada y no añadirá saldo al usuario."
                : "Esto marcara la solicitud como rechazada y no cambiara el plan del usuario."}
          </p>
          <div className="profile-actions">
            <button className="quiet-button" type="button" onClick={onCancel} disabled={busy}>Cancelar</button>
            <button className={isApproval ? "primary-action" : "primary-action danger-primary"} type="button" onClick={handleConfirm} disabled={busy}>
              {busy ? "Procesando..." : isApproval ? "Aceptar pago" : "Rechazar pago"}
            </button>
          </div>
        </div>
      </section>
    </div>
  ), document.body);
}

function statusLabel(status) {
  if (status === "approved") return "Aprobado";
  if (status === "rejected") return "Rechazado";
  return "Pendiente";
}

function planLabel(plan) {
  return plan === "excellence" ? "Excellence" : "Pro";
}

function packageLabel(packageId) {
  return ({ basic: "Basic", pro: "Pro", premium: "Premium", excellence: "Excellence", master: "Master" })[packageId] ?? "Paquete";
}

function matchesPaymentFilters(payment, career, packageType) {
  if (career !== "all" && !(payment.careers ?? []).includes(career)) return false;
  if (packageType === "all") return true;
  if (packageType.startsWith("package:")) return payment.packageId === packageType.slice("package:".length);
  if (packageType.startsWith("subscription:")) return !payment.packageId && payment.plan === packageType.slice("subscription:".length);
  return true;
}

function matchesPaymentDateRange(payment, startAt, endAt) {
  const createdAt = Number(payment.createdAt);
  if (!Number.isFinite(createdAt)) return false;
  if (typeof startAt === "number" && createdAt < startAt) return false;
  if (typeof endAt === "number" && createdAt > endAt) return false;
  return true;
}

function formatCareers(careers = []) {
  const labels = Object.fromEntries(careerOptions.map(({ value, label }) => [value, label]));
  return careers.length ? careers.map((id) => labels[id] ?? id).join(", ") : "Sin carrera registrada";
}

function localDateStart(value) {
  if (!value) return undefined;
  return new Date(`${value}T00:00:00`).getTime();
}

function localDateEnd(value) {
  if (!value) return undefined;
  return new Date(`${value}T23:59:59.999`).getTime();
}

function formatDateTime(timestamp) {
  return new Date(timestamp).toLocaleString("es-VE", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatBs(value) {
  return Number(value ?? 0).toLocaleString("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
