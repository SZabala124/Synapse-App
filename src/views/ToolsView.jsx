import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { matchesFuzzySearch } from "../utils/fuzzySearch";
import { AlgebraToolModal } from "./tools/AlgebraOperationsTool";
import { FactorizationToolModal } from "./tools/FactorizationTool";
import { PiecewiseGraphToolModal } from "./tools/PiecewiseGraphTool";
import { QuadraticAnalysisToolModal } from "./tools/QuadraticAnalysisTool";
import { RationalizationToolModal } from "./tools/RationalizationTool";
import { TruthTableModal } from "./tools/TruthTableTool";

const toolCatalog = [
  {
    id: "algebra-operations",
    title: "Operaciones algebraicas",
    subject: "sub-matematica-basica",
    type: "Algebra",
    topic: "Distributiva y Productos Notables",
    status: "Disponible",
    difficulty: "Pro",
    updatedAt: "2026-06-08",
    description: "Resuelve distributiva, productos de binomios y productos notables con explicacion paso a paso.",
  },
  {
    id: "truth-table",
    title: "Tabla de verdad de proposiciones",
    subject: "sub-matematica-basica",
    type: "Proposiciones Lógicas",
    topic: "Proposiciones Lógicas y Tablas de la Verdad",
    status: "Disponible",
    difficulty: "Pro",
    updatedAt: "2026-06-07",
    description: "Calcula la tabla de verdad completa para proposiciones lógicas con 2 a 4 variables.",
  },
  {
    id: "factorization",
    title: "Factorización",
    subject: "sub-matematica-basica",
    type: "Algebra",
    topic: "Factor Común, Agrupación y Trinomios",
    status: "Disponible",
    difficulty: "Pro",
    updatedAt: "2026-06-09",
    description: "Factoriza expresiones por factor común, agrupación, diferencia de cuadrados y trinomios.",
  },
  {
    id: "rationalization",
    title: "Racionalización",
    subject: "sub-matematica-basica",
    type: "Algebra",
    topic: "Radicales y Conjugados",
    status: "Disponible",
    difficulty: "Pro",
    updatedAt: "2026-06-09",
    description: "Elimina radicales del denominador usando raices equivalentes y conjugados.",
  },
  {
    id: "quadratic-analysis",
    title: "Análisis gráfico de cuadráticas",
    subject: "sub-matematica-basica",
    type: "Funciones",
    topic: "Parabolas, Vertice, Dominio y Rango",
    status: "Disponible",
    difficulty: "Pro",
    updatedAt: "2026-06-12",
    description: "Grafica una función cuadrática y calcula vértice, eje, concavidad, cortes, dominio, rango e intervalos.",
  },
  {
    id: "piecewise-graph",
    title: "Lectura de graficas por tramos",
    subject: "sub-matematica-basica",
    type: "Funciones",
    topic: "Tramos, Puntos Abiertos e Inyectividad",
    status: "Disponible",
    difficulty: "Pro",
    updatedAt: "2026-06-12",
    description: "Crea gráficas por tramos con puntos abiertos o cerrados, obtiene sus ecuaciones y revisa inyectividad.",
  },
];

const fallbackSubjects = [
  { id: "sub-matematica-basica", name: "Matemática Básica" },
];
const TOOL_SYBITS_COST = 30;

export function ToolsView({
  subjects,
  search,
  subject = "Todas",
  sort = "Recientes",
  limit = 6,
  hasMore = false,
  onLoadMore,
  onSearchChange,
  onSubjectChange,
  onSortChange,
  userEmail,
  currentPlan = "free",
  entitlements = null,
  toolsLocked = false,
}) {
  const [toolType, setToolType] = useState("Todos");
  const [activeTool, setActiveTool] = useState(null);
  const [accessPrompt, setAccessPrompt] = useState(null);
  const loadMoreRef = useRef(null);
  const loadingMoreRef = useRef(false);
  const consumeToolAccess = useMutation(api.users.consumeToolAccess);
  const allSubjects = useMemo(() => mergeSubjects(subjects, fallbackSubjects), [subjects]);
  const allowedSubjectIds = useMemo(() => new Set(subjects.map((item) => item.id)), [subjects]);

  useEffect(() => {
    if (!activeTool && !accessPrompt) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [accessPrompt, activeTool]);

  const visibleTools = useMemo(() => {
    const filtered = toolCatalog.filter((tool) => {
      if (allowedSubjectIds.size > 0 && !allowedSubjectIds.has(tool.subject)) return false;
      const subjectLabel = subjectName(allSubjects, tool.subject);
      const matchesSearch = matchesFuzzySearch(search, [tool.title, tool.type, tool.topic, tool.description, subjectLabel, tool.difficulty]);
      const matchesSubject = subject === "Todas" || tool.subject === subject;
      const matchesType = toolType === "Todos" || tool.type === toolType;
      return matchesSearch && matchesSubject && matchesType;
    });

    if (sort === "A-Z") return [...filtered].sort((left, right) => left.title.localeCompare(right.title));
    return [...filtered].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  }, [allSubjects, allowedSubjectIds, search, sort, subject, toolType]);
  const shownTools = visibleTools.slice(0, limit);
  const canLoadMore = hasMore || shownTools.length < visibleTools.length;

  const scopedToolCatalog = toolCatalog.filter((tool) => allowedSubjectIds.size === 0 || allowedSubjectIds.has(tool.subject));
  const subjectCounts = countBy(scopedToolCatalog, "subject");
  const typeCounts = countBy(scopedToolCatalog, "type");
  const visibleSubjectOptions = allowedSubjectIds.size > 0
    ? allSubjects.filter((item) => allowedSubjectIds.has(item.id))
    : allSubjects;
  const subjectOptions = [
    { value: "Todas", label: "Todas las materias", count: scopedToolCatalog.length },
    ...visibleSubjectOptions.map((item) => ({ value: item.id, label: subjectName(allSubjects, item.id), count: subjectCounts.get(item.id) ?? 0 })),
  ];
  const typeOptions = [
    { value: "Todos", label: "Todos los tipos", count: scopedToolCatalog.length },
    ...Array.from(typeCounts.keys()).sort().map((type) => ({ value: type, label: type, count: typeCounts.get(type) ?? 0 })),
  ];

  function openToolFromKeyboard(event, tool) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    openTool(tool);
  }

  async function openTool(tool) {
    const isAdmin = Boolean(entitlements?.isAdmin);
    const isCollaborator = entitlements?.isCollaborator || entitlements?.userType === "collaborator";
    const isLibre = entitlements?.isLibre || entitlements?.userType === "libre";
    const isUnlocked = Boolean(entitlements?.tools?.usedIds?.includes(tool.id));
    if (isAdmin || isCollaborator || isLibre || isUnlocked) {
      setActiveTool(tool);
      return;
    }

    const initialBalance = currentPlan === "excellence" ? 600 : currentPlan === "pro" ? 180 : 15;
    const balance = Number(entitlements?.sybitsBalance ?? initialBalance);
    if (balance < TOOL_SYBITS_COST) {
      setAccessPrompt({
        title: "Saldo insuficiente",
        message: `Esta herramienta cuesta ${TOOL_SYBITS_COST} Sybits y tienes ${balance}. Compra un paquete para añadir Sybits a tu saldo.`,
        confirmLabel: "Ver paquetes",
        onConfirm: () => { window.location.hash = "plans"; },
        tool,
      });
      return;
    }

    setAccessPrompt({
      title: "Desbloquear herramienta",
      message: `Desbloquear ${tool.title} cuesta ${TOOL_SYBITS_COST} Sybits. Podrás usarla hasta el reinicio trimestral. Tu saldo quedará en ${balance - TOOL_SYBITS_COST} Sybits.`,
      confirmLabel: `Pagar ${TOOL_SYBITS_COST} Sybits`,
      needsConfirmation: true,
      onConfirm: () => consumeToolAccess({ email: userEmail, toolId: tool.id }),
      tool,
    });
  }

  useEffect(() => {
    loadingMoreRef.current = false;
  }, [canLoadMore, shownTools.length]);

  useEffect(() => {
    if (!canLoadMore || !onLoadMore || !loadMoreRef.current) return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting) || loadingMoreRef.current) return;
      loadingMoreRef.current = true;
      onLoadMore();
    }, { rootMargin: "240px" });
    observer.observe(loadMoreRef.current);
    return () => observer.disconnect();
  }, [canLoadMore, onLoadMore, shownTools.length]);

  return (
    <section className="workspace">
      <div className="workspace-header workspace-header-top-aligned tools-workspace-header">
        <div className="materials-heading-copy">
          <p className="eyebrow">Calculadoras academicas</p>
          <h1>Herramientas</h1>
          <p>{entitlements?.isCollaborator ? "Todas las herramientas están incluidas para colaboradores." : `Desbloquea cada herramienta por ${TOOL_SYBITS_COST} Sybits y úsala hasta el reinicio trimestral.`}</p>
          <div className="cache-note material-status-note">
            {toolsLocked ? "Herramientas disponibles desde el plan Pro" : `${visibleTools.length} herramientas encontradas`}
          </div>
        </div>
        <div className="library-search tools-library-search">
          <label className="library-search-field library-search-field-wide library-search-field-search">
            <span>Busqueda</span>
            <input value={search} onChange={(event) => onSearchChange(event.target.value)} type="search" placeholder="Buscar herramienta..." aria-label="Buscar herramienta" />
          </label>
          <div className="library-search-field library-search-field-subject">
            <span>Materia</span>
            <CustomSelect ariaLabel="Filtrar herramientas por materia" value={subject} options={subjectOptions} onChange={onSubjectChange} />
          </div>
          <div className="library-search-field">
            <span>Tipo</span>
            <CustomSelect ariaLabel="Filtrar herramientas por tipo" value={toolType} options={typeOptions} onChange={setToolType} />
          </div>
          <div className="library-search-field">
            <span>Orden</span>
            <CustomSelect ariaLabel="Ordenar herramientas" value={sort} options={["Recientes", "A-Z"].map((item) => ({ value: item, label: item }))} onChange={onSortChange} />
          </div>
        </div>
      </div>

      {toolsLocked ? (
        <section className="tool-upgrade-panel" aria-label="Herramientas bloqueadas">
          <p className="eyebrow">Mejora tu plan</p>
          <h2>Las herramientas empiezan en Pro</h2>
          <p>Tu plan actual tiene 0 usos de herramientas disponibles. Para abrir calculadoras y asistentes académicos, mejora a Pro o Excellence.</p>
          <a className="primary-action" href="#plans">Ver planes</a>
        </section>
      ) : (
      <section className="material-grid tools-grid" aria-label="Herramientas academicas">
        {visibleTools.length === 0 && (
          <article className="material-empty-state">
            <h3>No hay herramientas con esos filtros</h3>
          <p>Prueba otra materia o una búsqueda más general.</p>
          </article>
        )}
        {shownTools.map((tool) => {
          const accessBadge = getToolAccessBadge(tool, { currentPlan, entitlements });

          return (
          <article
            className={["material-card", "tool-card", "is-clickable", accessBadge?.className].filter(Boolean).join(" ")}
            key={tool.id}
            role="button"
            tabIndex={0}
            aria-label={`Abrir ${tool.title}`}
            onClick={() => openTool(tool)}
            onKeyDown={(event) => openToolFromKeyboard(event, tool)}
          >
            {accessBadge && (
              <span className="material-access-badge tool-access-badge" title={accessBadge.title} aria-label={accessBadge.title}>
                <span aria-hidden="true">{accessBadge.icon}</span>
                {accessBadge.label}
              </span>
            )}
            <div className="tool-card-icon" aria-hidden="true">{tool.type.slice(0, 2).toUpperCase()}</div>
            <div className="material-card-main">
              <span className="format-pill">{tool.type}</span>
              <h3>{tool.title}</h3>
              <p className="tool-card-description">{tool.description}</p>
              <div className="material-meta">
                <span className="material-subject-chip">{subjectName(allSubjects, tool.subject)}</span>
                <span className="material-level-chip">{tool.difficulty}</span>
              </div>
              <div className="tool-topic-chip">{tool.topic}</div>
            </div>
          </article>
          );
        })}
        {canLoadMore && (
          <div className="material-load-sentinel" ref={loadMoreRef} aria-live="polite">
            Sigue bajando para cargar más
          </div>
        )}
      </section>
      )}

      {activeTool?.id === "truth-table" && createPortal(<TruthTableModal onClose={() => setActiveTool(null)} />, document.body)}
      {activeTool?.id === "algebra-operations" && createPortal(<AlgebraToolModal onClose={() => setActiveTool(null)} />, document.body)}
      {activeTool?.id === "factorization" && createPortal(<FactorizationToolModal onClose={() => setActiveTool(null)} />, document.body)}
      {activeTool?.id === "rationalization" && createPortal(<RationalizationToolModal onClose={() => setActiveTool(null)} />, document.body)}
      {activeTool?.id === "quadratic-analysis" && createPortal(<QuadraticAnalysisToolModal onClose={() => setActiveTool(null)} />, document.body)}
      {activeTool?.id === "piecewise-graph" && createPortal(<PiecewiseGraphToolModal onClose={() => setActiveTool(null)} />, document.body)}
      {accessPrompt && createPortal(
        <ToolAccessModal
          prompt={accessPrompt}
          onClose={() => setAccessPrompt(null)}
          onContinue={async () => {
            try {
              await accessPrompt.onConfirm?.();
              if (accessPrompt.needsConfirmation) setActiveTool(accessPrompt.tool);
              setAccessPrompt(null);
            } catch (error) {
              setAccessPrompt((current) => ({
                ...current,
                message: error?.message ?? "No se pudo desbloquear la herramienta. Revisa tu saldo e inténtalo de nuevo.",
                confirmLabel: "Entendido",
                needsConfirmation: false,
                onConfirm: null,
              }));
            }
          }}
        />,
        document.body,
      )}
    </section>
  );
}

function getToolAccessBadge(tool, { currentPlan, entitlements }) {
  if (entitlements?.isLibre || entitlements?.userType === "libre") {
    return { className: "has-access-unlocked", icon: "✓", label: "Sybits ilimitados", title: "Puedes usar esta herramienta sin límite con tu cuenta Libre." };
  }
  if (entitlements?.isAdmin || entitlements?.isCollaborator || entitlements?.tools?.usedIds?.includes(tool.id)) {
    return { className: "has-access-unlocked", icon: "✓", label: entitlements?.isCollaborator ? "Incluida" : "Desbloqueada", title: entitlements?.isCollaborator ? "Incluida sin costo para colaboradores" : "Disponible hasta el reinicio trimestral" };
  }
  const initialBalance = currentPlan === "excellence" ? 600 : currentPlan === "pro" ? 180 : 15;
  const balance = Number(entitlements?.sybitsBalance ?? initialBalance);
  const canUnlock = balance >= TOOL_SYBITS_COST;
  return {
    className: canUnlock ? "has-access-quota" : "has-access-locked",
    icon: "◉",
    label: `${TOOL_SYBITS_COST} Sybits`,
    title: canUnlock
      ? `Tienes ${balance} Sybits. Puedes desbloquear esta herramienta por ${TOOL_SYBITS_COST} hasta el reinicio trimestral.`
      : `Necesitas ${TOOL_SYBITS_COST} Sybits para desbloquear esta herramienta. Tu saldo es ${balance}.`,
  };
}

function ToolAccessModal({ prompt, onClose, onContinue }) {
  const [busy, setBusy] = useState(false);

  async function handleContinue() {
    setBusy(true);
    try {
      await onContinue?.();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="course-detail-overlay is-visible" role="dialog" aria-modal="true">
      <section className="course-detail-modal feature-limit-modal">
        <header>
          <div>
            <p className="eyebrow">Uso de herramientas</p>
            <h2>{prompt.title}</h2>
          </div>
        </header>
        <div className="feature-limit-body">
          <p>{prompt.message}</p>
        </div>
        <footer className="feature-limit-actions">
          <button className="secondary-action" type="button" onClick={onClose} disabled={busy}>Cancelar</button>
          <button className="primary-action" type="button" onClick={handleContinue} disabled={busy}>
            {busy ? "Procesando..." : prompt.confirmLabel ?? "Continuar"}
          </button>
        </footer>
      </section>
    </div>
  );
}

function CustomSelect({ ariaLabel, value, options, onChange }) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value) ?? options[0];

  function selectOption(nextValue) {
    onChange?.(nextValue);
    setOpen(false);
  }

  return (
    <div className={open ? "custom-select is-open" : "custom-select"}>
      <button
        className="custom-select-trigger"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((current) => !current)}
        onBlur={(event) => {
          if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) setOpen(false);
        }}
      >
        <span className="custom-select-label">{selected?.label}</span>
        {selected?.count !== undefined && <span className="custom-select-count">{selected.count}</span>}
        <span className="custom-select-chevron" aria-hidden="true" />
      </button>
      {open && (
        <div className="custom-select-menu" role="listbox" tabIndex={-1} aria-label={ariaLabel}>
          {options.map((option) => (
            <button
              className={option.value === selected?.value ? "custom-select-option is-selected" : "custom-select-option"}
              type="button"
              role="option"
              aria-selected={option.value === selected?.value}
              key={option.value}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => selectOption(option.value)}
            >
              <span className="custom-select-label">{option.label}</span>
              {option.count !== undefined && <span className="custom-select-count">{option.count}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function mergeSubjects(subjects, extras) {
  const byId = new Map();
  for (const subject of [...subjects, ...extras]) byId.set(subject.id, subject);
  return Array.from(byId.values());
}

function countBy(items, key) {
  const counts = new Map();
  for (const item of items) {
    const value = item?.[key];
    if (!value) continue;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

function subjectName(subjects, id) {
  return prettifySpanishSubject(subjects.find((subject) => subject.id === id)?.name ?? id ?? "Materia");
}

function prettifySpanishSubject(value) {
  const cleanValue = String(value).trim();
  const knownSubjects = new Map([
    ["matematica basica", "Matemática Básica"],
  ]);
  return knownSubjects.get(cleanValue.toLowerCase()) ?? cleanValue;
}
