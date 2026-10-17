import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { flowPrograms } from "../../convex/flowData.js";
import { canonicalizeProfessorAssignments, professorCourseKey, professorCourses, professorCoursesForCode } from "../../convex/professorCourses.js";
import { matchesFuzzySearch } from "../utils/fuzzySearch";

const CATEGORIES = [
  ["explanation", "Calidad de explicación"],
  ["treatment", "Trato a los estudiantes"],
  ["exercises", "Realiza ejercicios en clase"],
  ["punctuality", "Puntualidad para la clase"],
  ["gradingSpeed", "Rapidez al entregar calificaciones"],
  ["correction", "Calidad de corrección"],
  ["classAlignment", "¿Las evaluaciones van acorde con lo visto en clase?"],
  ["evaluationDifficulty", "Dificultad de las evaluaciones"],
];
const EMPTY_RATINGS = Object.fromEntries(CATEGORIES.map(([key]) => [key, 0]));
const RATING_HINTS = {
  explanation: "1 = Muy deficiente · 5 = Excelente",
  treatment: "1 = Muy irrespetuoso · 5 = Muy respetuoso",
  exercises: "1 = Nunca realiza · 5 = Realiza constantemente",
  punctuality: "1 = Muy impuntual · 5 = Muy puntual",
  gradingSpeed: "1 = Tarda demasiado · 5 = Entrega muy rápido",
  correction: "1 = Muy mala · 5 = Excelente",
  classAlignment: "1 = No corresponden · 5 = Totalmente",
  evaluationDifficulty: "1 = Muy difícil · 5 = Muy fácil",
};
const COURSE_CATALOG = professorCourses;
const PROFESSORS_PER_PAGE = 20;
const BANNED_COMMENT_WORDS = [
  "maldit[oa]s?",
  "perr[oa]s?",
  "put[oa]s?",
  "mierd[ae]s?",
  "pendej[oa]s?",
  "cabr[oó]n(?:es)?",
  "maric[oa]s?",
  "idiot[ao]s?",
  "imb[eé]cil(?:es)?",
  "est[uú]pid[oa]s?",
  "maric[oó]n(?:es)?",
  "mamaguev[oa]s?",
  "hij[oa]s?[- ]de[- ]put[oa]s?",
  "vergas?",
  "caraj[oa]s?",
  "mam[oó]n(?:es)?",
  "paju[oa]s?",
  "ga[fv][oa]s?",
  "coñ[oa]s?",
  "jod(?:er|id[oa]s?|iendo)",
  "zorr[oa]s?",
  "desgraciad[oa]s?",
  "culer[oa]s?",
  "gonorre[ao]s?",
];
const BANNED_COMMENT_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}_])(?:${BANNED_COMMENT_WORDS.join("|")})(?![\\p{L}\\p{N}_])`,
  "giu",
);

function censorProfessorComment(comment) {
  return String(comment ?? "").replace(BANNED_COMMENT_PATTERN, "***");
}

export function ProfessorsView({ currentUser, isAdmin = false }) {
  const professors = useQuery(api.professors.list, { userEmail: currentUser.email, includeArchived: isAdmin }) ?? [];
  const manageProfessor = useMutation(api.professors.manage);
  const [section, setSection] = useState("professors");
  const [careerFilter, setCareerFilter] = useState("all");
  const [courseFilter, setCourseFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const modalOpen = formOpen || Boolean(selected);

  useEffect(() => {
    if (!modalOpen) return undefined;
    const html = document.documentElement;
    const body = document.body;
    const previousHtmlOverflow = html.style.overflow;
    const previousBodyOverflow = body.style.overflow;
    const previousBodyPadding = body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - html.clientWidth;
    html.classList.add("professor-modal-open");
    body.classList.add("professor-modal-open");
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    if (scrollbarWidth > 0) body.style.paddingRight = `${scrollbarWidth}px`;
    return () => {
      html.classList.remove("professor-modal-open");
      body.classList.remove("professor-modal-open");
      html.style.overflow = previousHtmlOverflow;
      body.style.overflow = previousBodyOverflow;
      body.style.paddingRight = previousBodyPadding;
    };
  }, [modalOpen]);

  const availableCourses = useMemo(() => careerFilter === "all"
    ? COURSE_CATALOG
    : COURSE_CATALOG.filter((course) => course.careerIds.includes(careerFilter)), [careerFilter]);
  const selectedCourse = courseFilter === "all"
    ? null
    : COURSE_CATALOG.find((course) => courseAssignmentKey(course) === courseFilter);
  const visibleProfessors = useMemo(() => {
    const filtered = professors.filter((professor) => {
      if (section !== "admin" && !professor.active) return false;
      if (careerFilter !== "all" && !professor.careerIds.includes(careerFilter)) return false;
      if (selectedCourse) {
        const assignments = getProfessorAssignments(professor);
        const matchesCourse = assignments.length
          ? assignments.some((assignment) => courseAssignmentKey(assignment) === courseAssignmentKey(selectedCourse))
          : professor.courseCodes.some((code) => selectedCourse.codes.includes(code));
        if (!matchesCourse) return false;
      } else if (courseFilter !== "all" && !professor.courseCodes.includes(courseFilter)) return false;
      if (search) {
        const matchesProfessor = matchesFuzzySearch(search, [professor.name]);
        const matchesCourse = matchesFuzzySearch(search, getProfessorAssignments(professor).flatMap((assignment) => {
          const course = COURSE_CATALOG.find((item) => item.id === courseAssignmentKey(assignment));
          return course ? [course.name, ...course.codes, ...course.searchNames] : [assignment.code, assignment.name];
        }));
        if (!matchesProfessor && !matchesCourse) return false;
      }
      return true;
    });
    return section === "ranking" ? filtered.sort((a, b) => overall(b) - overall(a) || b.ratingCount - a.ratingCount) : filtered;
  }, [careerFilter, courseFilter, professors, search, section, selectedCourse]);
  const pageCount = Math.max(1, Math.ceil(visibleProfessors.length / PROFESSORS_PER_PAGE));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * PROFESSORS_PER_PAGE;
  const pagedProfessors = visibleProfessors.slice(pageStart, pageStart + PROFESSORS_PER_PAGE);
  const selectedProfessor = selected && professors.find((professor) => professor._id === selected._id) || selected;

  useEffect(() => {
    setPage(1);
  }, [careerFilter, courseFilter, search, section]);

  async function saveProfessor(event) {
    event.preventDefault();
    const courseAssignments = editing?.courseAssignments ?? expandLegacyCourseAssignments(editing?.courseCodes ?? []);
    if (!courseAssignments.length) {
      setError("Asigna al menos una materia al profesor.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await manageProfessor({
        adminEmail: currentUser.email,
        professorId: editing._id,
        name: editing.name,
        courseAssignments,
        active: editing.active,
      });
      setFormOpen(false);
      setEditing(null);
    } catch (saveError) {
      setError(saveError?.message ?? "No se pudo guardar el profesor.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(professor) {
    try {
      await manageProfessor({ adminEmail: currentUser.email, professorId: professor._id, name: professor.name, courseAssignments: getProfessorAssignments(professor), active: !professor.active });
    } catch (saveError) {
      setError(saveError?.message ?? "No se pudo actualizar el profesor.");
    }
  }

  function startCreate() {
    setEditing({ name: "", courseCodes: [], courseAssignments: [], active: true });
    setCareerFilter("all");
    setFormOpen(true);
    setError("");
  }

  return <section className="workspace professors-workspace">
    <header className="workspace-header professors-header">
      <div className="materials-heading-copy">
        <p className="eyebrow">Comunidad académica</p>
        <h1>Profesores</h1>
        <p>Consulta experiencias y evaluaciones anónimas de quienes enseñan tus materias.</p>
      </div>
      {isAdmin && <button className="primary-action" type="button" onClick={startCreate}>Añadir profesor</button>}
    </header>

    <div className="professors-privacy-note"><strong>Evaluaciones anónimas</strong><span>No se muestra ni se almacena tu correo junto a la encuesta. Ni otros usuarios ni administradores pueden saber quién la realizó.</span></div>

    <div className="professors-toolbar">
      <div className="professors-tabs" role="tablist" aria-label="Secciones de profesores">
        <button type="button" role="tab" aria-selected={section === "professors"} className={section === "professors" ? "is-active" : ""} onClick={() => setSection("professors")}>Profesores</button>
        <button type="button" role="tab" aria-selected={section === "ranking"} className={section === "ranking" ? "is-active" : ""} onClick={() => setSection("ranking")}>Tabla de clasificación</button>
        {isAdmin && <button type="button" role="tab" aria-selected={section === "admin"} className={section === "admin" ? "is-active" : ""} onClick={() => setSection("admin")}>Administrar</button>}
      </div>
      <div className="professors-filters">
        <label className="professors-search"><span>Buscar</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre del profesor o materia" /></label>
        <FilterSelect label="Carrera" value={careerFilter} onChange={(value) => { setCareerFilter(value); setCourseFilter("all"); }} options={[{ value: "all", label: "Toda la universidad" }, ...flowPrograms.map((program) => ({ value: program.id, label: program.name }))]} />
        <FilterSelect label="Materia" value={courseFilter} onChange={setCourseFilter} searchable searchPlaceholder="Buscar materia..." options={[{ value: "all", label: "Todas las materias" }, ...availableCourses.map((course) => ({ value: course.id, label: `${course.code} · ${course.name}`, searchTerms: [...course.codes, ...course.searchNames] }))]} />
      </div>
    </div>

    {section === "ranking" && <p className="professors-ranking-caption">Ordenado por la suma de los promedios de las categorías que ya tienen respuestas.</p>}
    {error && !formOpen && <p className="professors-error" role="alert">{error}</p>}
    {visibleProfessors.length > PROFESSORS_PER_PAGE && <ProfessorPagination visibleCount={visibleProfessors.length} pageStart={pageStart} currentPage={currentPage} pageCount={pageCount} onPageChange={setPage} position="top" />}
    {visibleProfessors.length === 0 ? <div className="material-empty-state professors-empty"><h2>{section === "admin" ? "Aún no hay profesores registrados" : "No hay profesores con esos filtros"}</h2><p>{section === "admin" ? "Añade profesores y asígnales las materias que dictan." : "Prueba otra carrera, materia o búsqueda."}</p></div> : <div className={section === "ranking" ? "professors-list is-ranking" : "professors-list"}>
      {pagedProfessors.map((professor, index) => <ProfessorCard key={professor._id} professor={professor} rank={section === "ranking" ? pageStart + index + 1 : null} onOpen={() => setSelected(professor)} onEdit={isAdmin ? () => { setEditing({ ...professor, courseAssignments: getProfessorAssignments(professor) }); setFormOpen(true); setError(""); } : null} onToggleActive={isAdmin && section === "admin" ? () => void toggleActive(professor) : null} />)}
    </div>}
    {visibleProfessors.length > PROFESSORS_PER_PAGE && <ProfessorPagination visibleCount={visibleProfessors.length} pageStart={pageStart} currentPage={currentPage} pageCount={pageCount} onPageChange={setPage} position="bottom" />}

    {selectedProfessor && <ProfessorDetails professor={selectedProfessor} currentUser={currentUser} isAdmin={isAdmin} onClose={() => setSelected(null)} />}
    {formOpen && editing && <ProfessorForm
      editing={editing}
      careerFilter={careerFilter}
      setCareerFilter={setCareerFilter}
      availableCourses={availableCourses}
      onChange={setEditing}
      onSave={saveProfessor}
      onClose={() => { setFormOpen(false); setError(""); }}
      saving={saving}
      error={error}
    />}
  </section>;
}

function ProfessorPagination({ visibleCount, pageStart, currentPage, pageCount, onPageChange, position }) {
  return <nav className={`professors-pagination is-${position}`} aria-label={`Paginación ${position === "top" ? "superior" : "inferior"} de profesores`}>
    <span className="professors-pagination-summary"><span>Mostrando</span><strong>{pageStart + 1}–{Math.min(pageStart + PROFESSORS_PER_PAGE, visibleCount)}</strong><span>de</span><strong>{visibleCount}</strong></span>
    <div><button className="quiet-button" type="button" disabled={currentPage === 1} onClick={() => onPageChange(currentPage - 1)}>Anterior</button><span className="professors-pagination-page" aria-live="polite"><span>Página</span><strong>{currentPage}</strong><span>de</span><strong>{pageCount}</strong></span><button className="quiet-button" type="button" disabled={currentPage === pageCount} onClick={() => onPageChange(currentPage + 1)}>Siguiente</button></div>
  </nav>;
}

function ProfessorCard({ professor, rank, onOpen, onEdit, onToggleActive }) {
  const totalScore = professor.ratingCount ? overall(professor) : null;
  return <article className={`professor-card${professor.active ? "" : " is-archived"}`}>
    <button className="professor-card-open" type="button" onClick={onOpen}>
      {rank && <span className={`professor-rank${rank <= 3 ? ` is-top-${rank}` : ""}`} aria-label={`Posición ${rank}`}>#{rank}</span>}
      <span className="professor-card-main"><strong>{professor.name}</strong><small>{professorCourseLabels(professor).join(" · ")}</small></span>
      <span className="professor-score"><span className={`professor-score-line${totalScore !== null ? ` is-${professorRating(totalScore).level}` : ""}`}>{totalScore !== null && <ProfessorRatingBadge score={totalScore} />}<strong>{totalScore !== null ? totalScore.toFixed(1) : "—"}<small>/{overallMax(professor)}</small></strong></span><span>{professor.ratingCount ? `${professor.ratingCount} encuesta${professor.ratingCount === 1 ? "" : "s"}` : "Sin evaluaciones"}</span></span>
      <span className="professor-mini-ratings">{CATEGORIES.map(([key, label]) => <span key={key} title={label}><small><span className="professor-mini-label-compact">{shortCategory(label)}</span><span className="professor-mini-label-full">{label}</span></small><strong>{categoryCount(professor, key) ? average(professor, key).toFixed(1) : "—"}<i>/5</i></strong></span>)}</span>
    </button>
    {onEdit && <div className="professor-card-admin"><button className="small-action" type="button" onClick={onEdit}>Editar</button>{onToggleActive && <button className="small-action" type="button" onClick={onToggleActive}>{professor.active ? "Archivar" : "Reactivar"}</button>}</div>}
  </article>;
}

function ProfessorDetails({ professor, currentUser, isAdmin, onClose }) {
  const { results, status, loadMore, isLoading } = usePaginatedQuery(api.professors.reviews, { userEmail: currentUser.email, professorId: professor._id }, { initialNumItems: 12 });
  const myReview = useQuery(api.professors.myReview, { userEmail: currentUser.email, professorId: professor._id });
  const removeMyReview = useMutation(api.professors.removeMyReview);
  const removeReview = useMutation(api.professors.removeReview);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [reviewToRemove, setReviewToRemove] = useState(null);
  const [reviewRemoveBusy, setReviewRemoveBusy] = useState(false);
  const [reviewRemoveError, setReviewRemoveError] = useState("");

  async function deleteReview() {
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await removeMyReview({ userEmail: currentUser.email, professorId: professor._id });
      setDeleteConfirm(false);
    } catch (error) {
      setDeleteError(error?.message ?? "No se pudo borrar tu evaluación.");
    } finally {
      setDeleteBusy(false);
    }
  }

  async function deleteAdminReview() {
    if (!reviewToRemove) return;
    setReviewRemoveBusy(true);
    setReviewRemoveError("");
    try {
      await removeReview({ adminEmail: currentUser.email, reviewId: reviewToRemove._id });
      setReviewToRemove(null);
    } catch (error) {
      setReviewRemoveError(error?.message ?? "No se pudo eliminar la evaluación.");
    } finally {
      setReviewRemoveBusy(false);
    }
  }

  return createPortal(<div className="professor-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="professor-modal professor-details-modal" role="dialog" aria-modal="true" aria-labelledby="professor-title">
      <header className="professor-modal-header"><div><p className="eyebrow">Perfil del profesor</p><h2 id="professor-title">{professor.name}</h2><p>{professorCourseLabels(professor).join(" · ")}</p></div><button className="professor-close" type="button" aria-label="Cerrar" onClick={onClose}>×</button></header>
      <div className="professor-detail-summary"><div className="professor-total-score"><div className={`professor-score-line${professor.ratingCount > 0 ? ` is-${professorRating(overall(professor)).level}` : ""}`}>{professor.ratingCount > 0 && <ProfessorRatingBadge score={overall(professor)} />}<strong>{professor.ratingCount ? overall(professor).toFixed(1) : "—"}<small>/{overallMax(professor)}</small></strong></div><span>Suma de promedios · {professor.ratingCount} encuesta{professor.ratingCount === 1 ? "" : "s"}</span></div><div className="professor-category-grid">{CATEGORIES.map(([key, label]) => <div key={key}><span>{label}</span><strong>{categoryCount(professor, key) ? average(professor, key).toFixed(1) : "—"}<small>/5</small></strong></div>)}</div></div>
      <div className="professor-review-heading"><div><h3>Comentarios y encuestas</h3><p>Las respuestas son anónimas y se muestran sin datos identificativos.</p></div><div className="professor-own-review-actions">{professor.active && <button className="primary-action" type="button" onClick={() => setReviewOpen(true)}>{myReview ? "Editar mi evaluación" : "Evaluar profesor"}</button>}{myReview && <button className="small-action professor-delete-review-button" type="button" onClick={() => { setDeleteError(""); setDeleteConfirm(true); }}>Borrar mi evaluación</button>}{!professor.active && <span className="professor-archived-label">Profesor archivado</span>}</div></div>
      {deleteError && <p className="professors-error" role="alert">{deleteError}</p>}
      {reviewRemoveError && !reviewToRemove && <p className="professors-error" role="alert">{reviewRemoveError}</p>}
      <div className="professor-reviews">{results.map((review) => <article className="professor-review" key={review._id}>
        <div className="professor-review-meta"><strong>Encuesta anónima</strong><div className="professor-review-meta-actions"><time>{new Date(review.createdAt).toLocaleDateString("es-VE", { dateStyle: "medium" })}</time>{isAdmin && review.comment.trim() && <button className="small-action professor-admin-review-delete" type="button" aria-label="Eliminar comentario y calificaciones de esta evaluación" onClick={() => { setReviewRemoveError(""); setReviewToRemove(review); }}>Eliminar evaluación</button>}</div></div>
        {review.comment && <p>{censorProfessorComment(review.comment)}</p>}
        <div className="professor-review-scores">{CATEGORIES.map(([key, label]) => <span key={key}><small>{label}</small><strong>{review.ratings[key] ? <>{review.ratings[key]}/5 <b aria-label="estrellas">★</b></> : "Sin calificar"}</strong></span>)}</div>
      </article>)}{results.length === 0 && <p className="professors-no-reviews">Todavía no hay encuestas. Puedes ser la primera persona en evaluar.</p>}</div>
      {status === "CanLoadMore" && <button className="secondary-action professor-load-more" type="button" disabled={isLoading} onClick={() => loadMore(12)}>{isLoading ? "Cargando..." : "Cargar más encuestas"}</button>}
    </section>
    {reviewOpen && <ReviewForm professor={professor} currentUser={currentUser} previous={myReview} onClose={() => setReviewOpen(false)} />}
    {deleteConfirm && <div className="professor-delete-overlay"><section className="professor-delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-review-title"><h3 id="delete-review-title">¿Borrar tu evaluación?</h3><p>Se eliminarán tu comentario y tus calificaciones. Los promedios del profesor se actualizarán.</p><div><button className="quiet-button" type="button" disabled={deleteBusy} onClick={() => setDeleteConfirm(false)}>Cancelar</button><button className="primary-action danger-primary" type="button" disabled={deleteBusy} onClick={() => void deleteReview()}>{deleteBusy ? "Borrando..." : "Borrar evaluación"}</button></div></section></div>}
    {reviewToRemove && <div className="professor-delete-overlay"><section className="professor-delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-admin-review-title"><h3 id="delete-admin-review-title">¿Eliminar esta evaluación?</h3><p>Se eliminarán el comentario y las calificaciones de esta encuesta. Los promedios del profesor se actualizarán.</p>{reviewRemoveError && <p className="professors-error" role="alert">{reviewRemoveError}</p>}<div><button className="quiet-button" type="button" disabled={reviewRemoveBusy} onClick={() => { setReviewToRemove(null); setReviewRemoveError(""); }}>Cancelar</button><button className="primary-action danger-primary" type="button" disabled={reviewRemoveBusy} onClick={() => void deleteAdminReview()}>{reviewRemoveBusy ? "Eliminando..." : "Eliminar evaluación"}</button></div></section></div>}
  </div>, document.body);
}

function ReviewForm({ professor, currentUser, previous, onClose }) {
  const saveReview = useMutation(api.professors.save);
  const [comment, setComment] = useState("");
  const [ratings, setRatings] = useState({ ...EMPTY_RATINGS });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [initialized, setInitialized] = useState(false);
  useEffect(() => {
    if (previous === undefined || initialized) return;
    setComment(previous?.comment ?? "");
    setRatings({ ...EMPTY_RATINGS, ...previous?.ratings });
    setInitialized(true);
  }, [initialized, previous]);
  async function submit(event) {
    event.preventDefault();
    setError("");
    if (CATEGORIES.some(([key]) => !Number.isInteger(ratings[key]) || ratings[key] < 1 || ratings[key] > 5)) {
      setError("Debes calificar todas las categorías antes de enviar.");
      return;
    }
    setBusy(true);
    try {
      await saveReview({ userEmail: currentUser.email, professorId: professor._id, comment, ratings });
      onClose();
    } catch (saveError) {
      setError(saveError?.message ?? "No se pudo enviar la encuesta.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="professor-overlay professor-review-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <form className="professor-modal professor-review-form" role="dialog" aria-modal="true" aria-labelledby="review-title" onSubmit={submit}>
      <header className="professor-modal-header"><div><p className="eyebrow">Encuesta anónima</p><h2 id="review-title">Evaluar a {professor.name}</h2><p>Una evaluación por cuenta. Puedes actualizarla cuando quieras.</p></div><button className="professor-close" type="button" aria-label="Cerrar" onClick={onClose}>×</button></header>
      {previous === undefined ? <p role="status">Cargando tu encuesta...</p> : <>
        <p className="professor-respect-notice" role="note">Mantengamos el respeto por los profesores: no escribas insultos ni palabras groseras. Las palabras baneadas se mostrarán como *** en los comentarios publicados.</p>
        <div className="professor-rating-fields">{CATEGORIES.map(([key, label]) => <fieldset key={key}><legend>{label}</legend><small className="professor-rating-hint">{RATING_HINTS[key]}</small><StarRating value={ratings[key]} onChange={(value) => setRatings((current) => ({ ...current, [key]: value }))} label={label} /></fieldset>)}</div>
        <label className="professor-comment-field"><span>Comentario (opcional)</span><textarea value={comment} maxLength={1200} placeholder="Comparte tu experiencia con respeto..." onChange={(event) => setComment(event.target.value)} /><small>{comment.length}/1200</small></label>
        {error && <p className="professors-error" role="alert">{error}</p>}
        <footer className="professor-form-actions"><button className="quiet-button" type="button" onClick={onClose} disabled={busy}>Cancelar</button><button className="primary-action" type="submit" disabled={busy || Object.values(ratings).some((value) => value < 1)}>{busy ? "Enviando..." : previous ? "Actualizar evaluación" : "Enviar evaluación"}</button></footer>
      </>}
    </form>
  </div>;
}

function StarRating({ value, onChange, label }) {
  return <div className="professor-star-input" role="radiogroup" aria-label={label}>{[1, 2, 3, 4, 5].map((star) => <button key={star} className={star <= value ? "is-selected" : ""} type="button" role="radio" aria-checked={value === star} aria-label={`${star} ${star === 1 ? "estrella" : "estrellas"}`} onClick={() => onChange(star)}>★</button>)}</div>;
}

function professorRating(score) {
  if (score < 1) return null;
  return score < 11
    ? { level: "terrible", label: "Profesor(a) que debe mejorar" }
    : score < 20
      ? { level: "bad", label: "Profesor(a) que puede mejorar" }
      : score < 31
        ? { level: "average", label: "Buen(a) profesor(a)" }
        : score < 36
          ? { level: "good", label: "Muy buen(a) profesor(a)" }
          : { level: "excellent", label: "Excelente profesor(a)" };
}

function ProfessorRatingBadge({ score }) {
  const rating = professorRating(score);
  if (!rating) return null;
  return <span className={`professor-rating-badge is-${rating.level}`}>{rating.label}</span>;
}

function ProfessorForm({ editing, careerFilter, setCareerFilter, availableCourses, onChange, onSave, onClose, saving, error }) {
  const courseAssignments = editing.courseAssignments ?? expandLegacyCourseAssignments(editing.courseCodes);
  const assigned = new Set(courseAssignments.map(courseAssignmentKey));
  const [courseSearch, setCourseSearch] = useState("");
  const filteredCourses = availableCourses.filter((course) => matchesFuzzySearch(courseSearch, [course.name, ...course.codes, ...course.searchNames]));
  function toggleCourse(course, checked) {
    onChange((current) => {
      const currentAssignments = current.courseAssignments ?? expandLegacyCourseAssignments(current.courseCodes);
      const nextAssignments = canonicalizeProfessorAssignments(checked
        ? [...currentAssignments, { code: course.code, name: course.name }]
        : currentAssignments.filter((assignment) => courseAssignmentKey(assignment) !== courseAssignmentKey(course)));
      return { ...current, courseAssignments: nextAssignments, courseCodes: [...new Set(nextAssignments.map((assignment) => assignment.code))] };
    });
  }
  return createPortal(<div className="professor-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <form className="professor-modal professor-manage-form" role="dialog" aria-modal="true" aria-labelledby="professor-form-title" onSubmit={onSave}>
      <header className="professor-modal-header"><div><p className="eyebrow">Administración</p><h2 id="professor-form-title">{editing._id ? "Editar profesor" : "Añadir profesor"}</h2></div><button className="professor-close" type="button" aria-label="Cerrar" onClick={onClose}>×</button></header>
      <label className="professor-comment-field"><span>Nombre completo</span><input value={editing.name} required minLength={3} maxLength={100} onChange={(event) => onChange((current) => ({ ...current, name: event.target.value }))} /></label>
      <FilterSelect label="Filtrar materias por carrera" value={careerFilter} onChange={setCareerFilter} options={[{ value: "all", label: "Todas las carreras" }, ...flowPrograms.map((program) => ({ value: program.id, label: program.name }))]} />
      <label className="professor-comment-field"><span>Buscar materia</span><input value={courseSearch} onChange={(event) => setCourseSearch(event.target.value)} placeholder="Código o nombre" /></label>
      <fieldset className="professor-course-picker"><legend>Materias que dicta ({courseAssignments.length})</legend><div>{filteredCourses.map((course) => <label key={courseAssignmentKey(course)}><input type="checkbox" checked={assigned.has(courseAssignmentKey(course))} onChange={(event) => toggleCourse(course, event.target.checked)} /><span><strong>{course.code}</strong>{course.name}</span></label>)}</div>{filteredCourses.length === 0 && <p>No hay materias que coincidan con la búsqueda.</p>}</fieldset>
      {editing._id && <label className="professor-active-toggle"><input type="checkbox" checked={editing.active} onChange={(event) => onChange((current) => ({ ...current, active: event.target.checked }))} /> Profesor activo</label>}
      {error && <p className="professors-error" role="alert">{error}</p>}
      <footer className="professor-form-actions"><button className="quiet-button" type="button" onClick={onClose} disabled={saving}>Cancelar</button><button className="primary-action" type="submit" disabled={saving}>{saving ? "Guardando..." : "Guardar profesor"}</button></footer>
    </form>
  </div>, document.body);
}

function FilterSelect({ label, value, onChange, options, searchable = false, searchPlaceholder = "Buscar..." }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = options.find((option) => option.value === value) ?? options[0];
  const visibleOptions = searchable && query.trim()
    ? options.filter((option) => matchesFuzzySearch(query, [option.label, option.value, ...(option.searchTerms ?? [])]))
    : options;

  function selectOption(nextValue) {
    onChange(nextValue);
    setOpen(false);
    setQuery("");
  }

  return <div className="professor-filter"><span>{label}</span><div className={open ? "custom-select is-open" : "custom-select"}>
    <button type="button" className="custom-select-trigger" aria-label={label} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((state) => !state)} onBlur={(event) => { if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) setOpen(false); }}><span className="custom-select-label">{selected?.label}</span><span className="custom-select-chevron" aria-hidden="true" /></button>
    {open && <div className="custom-select-menu" role="listbox" tabIndex={-1} aria-label={label}>
      {searchable && <div className="custom-select-search" role="presentation"><input type="search" value={query} placeholder={searchPlaceholder} aria-label={searchPlaceholder} onChange={(event) => setQuery(event.target.value)} onMouseDown={(event) => event.stopPropagation()} /></div>}
      <div className="custom-select-options">
        {visibleOptions.map((option) => <button key={option.value} type="button" role="option" aria-selected={option.value === selected?.value} className={option.value === selected?.value ? "custom-select-option is-selected" : "custom-select-option"} onMouseDown={(event) => event.preventDefault()} onClick={() => selectOption(option.value)}><span className="custom-select-label">{option.label}</span></button>)}
        {visibleOptions.length === 0 && <div className="custom-select-empty">No hay materias con ese nombre.</div>}
      </div>
    </div>}
  </div></div>;
}

function courseAssignmentKey(course) {
  return professorCourseKey(course);
}

function expandLegacyCourseAssignments(courseCodes = []) {
  return canonicalizeProfessorAssignments(courseCodes.flatMap((code) => professorCoursesForCode(code)));
}

function getProfessorAssignments(professor) {
  return professor.courseAssignments?.length
    ? canonicalizeProfessorAssignments(professor.courseAssignments)
    : expandLegacyCourseAssignments(professor.courseCodes);
}

function professorCourseLabels(professor) {
  return getProfessorAssignments(professor).map(({ code, name }) => `${code} · ${name}`);
}

function average(professor, category) {
  const count = categoryCount(professor, category);
  return count ? (professor.ratingSums?.[category] ?? 0) / count : 0;
}

function overall(professor) {
  return CATEGORIES.reduce((total, [key]) => total + (categoryCount(professor, key) ? average(professor, key) : 0), 0);
}

function categoryCount(professor, category) {
  if (professor.ratingCategoryCounts?.[category] !== undefined) return professor.ratingCategoryCounts[category];
  return CATEGORIES.slice(0, 6).some(([key]) => key === category) ? professor.ratingCount : 0;
}

function overallMax(professor) {
  return CATEGORIES.reduce((total, [key]) => total + (categoryCount(professor, key) ? 5 : 0), 0);
}

function shortCategory(label) {
  return label.replace(/[¿?]/g, "").split(" ").slice(0, 2).join(" ");
}
