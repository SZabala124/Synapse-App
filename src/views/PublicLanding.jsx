import { useState } from "react";
import logoUrl from "../../Synapse.svg";
import sybitsIconUrl from "../../Sybits.svg";
import { TOKEN_PACKAGES } from "../../convex/paymentPricing";
import { LegalLinks } from "../components/LegalDocuments";

const sampleQuarterWeeks = [
  [null, null, null, 1, 2, 3, 4],
  [5, 6, 7, 8, 9, 10, 11],
  [12, 13, 14, 15, 16, 17, 18],
  [19, 20, 21, 22, 23, 24, 25],
  [26, 27, 28, 29, 30, 31, null],
];

const sampleQuarterEvents = {
  2: ["event-clay"],
  13: ["event-teal"],
  14: ["event-gold"],
  16: ["event-clay"],
  21: ["event-gold"],
  22: ["event-blue"],
  26: ["event-gold"],
  28: ["event-gold"],
  29: ["event-blue", "event-teal"],
};

const sampleQuarterSchedule = [
  { time: "7:00", days: { Tue: ["FPTSP20", "gold"], Wed: ["FPTM21", "teal"] } },
  { time: "8:45", days: { Mon: ["FBTEM02", "clay"], Wed: ["FBTEM02", "clay"] } },
  { time: "10:30", days: { Tue: ["FPTM21", "teal"], Thu: ["FPTM21", "teal"] } },
  { time: "12:15", days: { Mon: ["FPTSP20", "gold"], Wed: ["FPTSP20", "gold"] } },
];

const features = [
  {
    number: "01",
    id: "flujograma",
    title: "Flujograma",
    description: "Entiende cómo se conectan las materias y decide qué cursar a continuación.",
    statusExplanations: [
      { label: "Cursada", status: "is-completed", description: "Ya completaste la materia; cuenta para créditos y prelaciones." },
      { label: "En curso", status: "is-current", description: "La estás cursando este período." },
      { label: "Planificada", status: "is-planned", description: "Tienes previsto cursarla más adelante." },
      { label: "Pendiente", status: "is-pending", description: "Aún no la cursas y está disponible para avanzar." },
      { label: "Bloqueada", status: "is-locked", description: "Faltan prelaciones o créditos requeridos." },
    ],
    details: ["Cada bloque muestra sus estrellas y dificultad promedio; en Calificaciones puedes comparar las materias y ordenar la lista."],
    previewType: "career",
    previewKicker: "VISTA DEL FLUJOGRAMA",
    previewTitle: "Bloque de materia y clasificación",
    className: "career",
  },
  {
    number: "02",
    id: "trimestre",
    title: "Trimestre",
    description: "Mantén en un mismo lugar el seguimiento y la planificación del período académico.",
    details: [],
    previewType: "quarter",
    previewKicker: "VISTA DE TRIMESTRE",
    previewTitle: "Seguimiento, notas y planificación",
    className: "quarter",
  },
  {
    number: "03",
    id: "materiales",
    title: "Materiales",
    description: "Encuentra recursos de estudio asociados a las materias que seleccionaste.",
    details: [
      "Busca por título y combina filtros por tipo, materia y nivel de acceso; ordena los resultados a tu gusto.",
      "Cada tarjeta muestra el formato, la materia, la valoración y si el recurso es gratis o Pro.",
    ],
    previewType: "materials",
    previewKicker: "FILTROS Y RECURSOS",
    previewTitle: "Encuentra el material que necesitas",
    className: "materials",
  },
  {
    number: "04",
    id: "herramientas",
    title: "Herramientas",
    description: "Resuelve ejercicios y explora conceptos con asistentes académicos interactivos.",
    details: [
      "Practica álgebra, factorización y racionalización paso a paso.",
      "Construye tablas de verdad y analiza funciones cuadráticas.",
      "Grafica funciones por tramos y revisa sus propiedades.",
      "La sección está en fase Beta; poco a poco se añadirán más herramientas.",
    ],
    previewType: "tools",
    previewKicker: "HERRAMIENTAS EN BETA",
    previewTitle: "Práctica interactiva y guiada",
    className: "tools",
  },
  {
    number: "05",
    id: "profesores",
    title: "Profesores",
    description: "Consulta experiencias académicas y contribuye con tu propia valoración.",
    details: [
      "Encuentra docentes por nombre, carrera y materia.",
      "Compara sus promedios en ocho criterios y consulta la clasificación.",
      "Las opiniones se muestran de forma anónima, sin vincularse con el correo.",
    ],
    previewType: "professors",
    previewKicker: "PERFILES Y EVALUACIONES",
    previewTitle: "Conoce la experiencia de otros estudiantes",
    className: "professors",
  },
];

const landingSections = [
  ["public-flujograma", "Flujograma"],
  ["public-trimestre", "Trimestre"],
  ["public-materiales", "Materiales"],
  ["public-herramientas", "Herramientas"],
  ["public-profesores", "Profesores"],
  ["public-access", "Saldos y paquetes"],
];

let landingScrollFrame = null;
let landingScrollPreviousBehavior = null;

function scrollToLandingSection(id) {
  const section = document.getElementById(id);
  if (!section) return;

  if (landingScrollFrame !== null) {
    window.cancelAnimationFrame(landingScrollFrame);
    landingScrollFrame = null;
    document.documentElement.style.scrollBehavior = landingScrollPreviousBehavior ?? "";
  }

  const startY = window.scrollY;
  const targetY = Math.max(0, section.getBoundingClientRect().top + startY - 12);
  const distance = targetY - startY;
  const duration = Math.min(1100, Math.max(450, Math.abs(distance) * 0.65));
  const startedAt = performance.now();

  landingScrollPreviousBehavior = document.documentElement.style.scrollBehavior;
  document.documentElement.style.scrollBehavior = "auto";

  const animate = (now) => {
    const progress = Math.min(1, (now - startedAt) / duration);
    const eased = progress < 0.5
      ? 4 * progress * progress * progress
      : 1 - Math.pow(-2 * progress + 2, 3) / 2;

    window.scrollTo(0, startY + distance * eased);

    if (progress < 1) {
      landingScrollFrame = window.requestAnimationFrame(animate);
      return;
    }

    landingScrollFrame = null;
    document.documentElement.style.scrollBehavior = landingScrollPreviousBehavior ?? "";
    landingScrollPreviousBehavior = null;
  };

  landingScrollFrame = window.requestAnimationFrame(animate);
}

function formatPackageUsd(value) {
  const amount = Number(value ?? 0);
  return `$${amount.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function PublicLanding({ onAuthClick, theme = "light", onThemeChange }) {
  const [sectionsMenuOpen, setSectionsMenuOpen] = useState(false);
  const isDark = theme === "dark";

  return (
    <main className="public-landing">
      <header className="public-nav">
        <a className="brand" href="#landing" aria-label="Synapse Academia">
          <img className="brand-logo" src={logoUrl} alt="" aria-hidden="true" />
          <span>
            <strong>Synapse Academia</strong>
            <small>Tu carrera en un solo lugar</small>
          </span>
        </a>
        <button
          className="public-section-menu-toggle"
          type="button"
          aria-expanded={sectionsMenuOpen}
          aria-controls="public-section-links"
          onClick={() => setSectionsMenuOpen((open) => !open)}
        >
          <span className="public-section-menu-icon" aria-hidden="true"><i /><i /><i /></span>
          Secciones
        </button>
        <nav id="public-section-links" className={`public-section-nav${sectionsMenuOpen ? " is-open" : ""}`} aria-label="Secciones de Synapse">
          {landingSections.map(([id, label]) => (
            <a
              href={`#${id}`}
              key={id}
              onClick={(event) => {
                event.preventDefault();
                setSectionsMenuOpen(false);
                scrollToLandingSection(id);
              }}
            >
              {label}
            </a>
          ))}
        </nav>
        <div className="public-nav-actions">
          <button
            className="theme-toggle public-theme-toggle"
            type="button"
            aria-label={isDark ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
            aria-pressed={isDark}
            title={isDark ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
            onClick={() => onThemeChange?.(isDark ? "light" : "dark")}
          >
            <span className="theme-toggle-track" aria-hidden="true">
              <span className="theme-toggle-thumb">
                <span className="theme-toggle-sun" />
                <span className="theme-toggle-moon" />
              </span>
            </span>
          </button>
          <button className="secondary-action public-login-button" type="button" onClick={() => onAuthClick("signIn")}>
            Iniciar sesión
          </button>
        </div>
      </header>

      <section className="public-hero">
        <div className="public-hero-copy">
          <p className="eyebrow">Organización académica para tu carrera</p>
          <h1>Estudia con todo tu trimestre en contexto.</h1>
          <p>
            Ordena tu avance académico, encuentra materiales por materia, prepara tus evaluaciones y consulta valoraciones de profesores con Synapse.
          </p>
          <div className="hero-actions">
            <button className="primary-action" type="button" onClick={() => onAuthClick("signUp")}>
              Crear cuenta gratis
            </button>
            <button className="secondary-action" type="button" onClick={() => onAuthClick("signIn")}>
              Ya tengo cuenta
            </button>
          </div>
        </div>
      </section>

      <section className="public-features-section" aria-labelledby="public-features-title">
        <div className="public-section-heading">
          <p className="eyebrow">Una sección para cada parte de tu vida académica</p>
          <h2 id="public-features-title">Conoce lo que puedes hacer en Synapse</h2>
          <p>Desde organizar tu carrera hasta prepararte para una evaluación, cada herramienta tiene su propio espacio.</p>
        </div>
        <div className="public-feature-grid">
          {features.map((feature) => (
            <section className={`public-feature-card is-${feature.className}`} id={`public-${feature.id}`} aria-labelledby={`public-${feature.id}-title`} key={feature.number}>
              <div className="public-feature-copy">
                <span>{feature.number} · {feature.title}</span>
                <h3 id={`public-${feature.id}-title`}>{feature.title}</h3>
                <p>{feature.description}</p>
                {feature.statusExplanations ? (
                  <>
                    <ul className="public-flow-status-explanations">
                      {feature.statusExplanations.map((item) => (
                        <li key={item.label} data-status={item.label}>
                          <span className={`flow-status ${item.status}`}>{item.label}</span>
                          <span>{item.description}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="public-flow-ratings-copy">{feature.details[0]}</p>
                  </>
                ) : feature.previewType === "quarter" ? null : (
                  <ul>{feature.details.map((detail) => <li key={detail}>{detail}</li>)}</ul>
                )}
              </div>
              <aside className="public-feature-aside">
                <span>{feature.previewKicker}</span>
                <strong>{feature.previewTitle}</strong>
                {feature.previewType === "career" && (
                  <div className="public-flow-preview-stack">
                    <article className="public-flow-course-sample">
                      <small className="public-flow-course-prereq">Sin prelación</small>
                      <strong>FBTMM01</strong>
                      <h4>Matemática Básica</h4>
                      <div className="public-flow-course-difficulty">
                        <b>Dificultad</b><span aria-label="3.07 de 6 estrellas">★★★<i>★★★</i></span><strong>3.07/6</strong>
                      </div>
                      <span className="flow-status is-completed">Cursada</span>
                      <div className="public-flow-course-hours" aria-label="Horas y créditos">
                        <span><b>A</b>4</span><span><b>PS</b>0</span><span><b>L</b>0</span><span><b>AA</b>4</span><span><b>C</b>3</span>
                      </div>
                    </article>
                    <div className="public-flow-ranking-sample">
                      <span>TABLA DE CALIFICACIONES</span>
                      <table aria-label="Ejemplo de clasificación de materias por dificultad">
                        <thead><tr><th scope="col">Materia</th><th scope="col">Estrellas</th><th scope="col">Nivel</th></tr></thead>
                        <tbody>
                          <tr><th scope="row"><b>Física II</b><small>BPTFI02</small></th><td><span className="public-flow-ranking-score"><b>★★★★★<i>☆</i></b><small>5.15/6</small></span></td><td><span className="flow-rating-tag is-level-5">Muy difícil</span></td></tr>
                          <tr><th scope="row"><b>Matemáticas I</b><small>BPTM01</small></th><td><span className="public-flow-ranking-score"><b>★★★<i>☆☆☆</i></b><small>3.21/6</small></span></td><td><span className="flow-rating-tag is-level-3">Medio</span></td></tr>
                          <tr><th scope="row"><b>Competencias para Emprender</b><small>FPTEM01</small></th><td><span className="public-flow-ranking-score"><b>★★<i>☆☆☆☆</i></b><small>2.07/6</small></span></td><td><span className="flow-rating-tag is-level-2">Fácil</span></td></tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
                {feature.previewType === "quarter" && (
                  <div className="public-quarter-preview">
                    <section className="public-quarter-story">
                      <div className="public-quarter-story-copy">
                        <span>01 · SEGUIMIENTO</span>
                        <h4>Revisa tu avance</h4>
                        <p>Consulta el acumulado, el porcentaje evaluado, tu promedio y la nota que necesitas para alcanzar tu meta.</p>
                      </div>
                      <section className="public-quarter-tracker">
                      <header><div><span>SEGUIMIENTO DE MATERIA</span><strong>Simulación <small>FPTSP20</small></strong></div><span className="public-quarter-tracker-toggle">Ocultar seguimiento⌃</span></header>
                      <div className="public-quarter-metrics">
                        <div><span>Acumulado</span><strong>0.00 / 20</strong></div>
                        <div><span>Porcentaje calificado</span><strong>0.0%</strong></div>
                        <div><span>Promedio de lo calificado</span><strong>Sin notas</strong></div>
                      </div>
                      <p>Para llegar a <b>9.5/20</b>, necesitas promediar <b>9.50/20</b> en lo que falta.</p>
                      </section>
                    </section>

                    <section className="public-quarter-story is-reversed">
                      <div className="public-quarter-story-copy">
                        <span>02 · EVALUACIONES</span>
                        <h4>Registra cada entrega</h4>
                        <p>Organiza tareas y parciales con su ponderación, fecha, calificación y estado.</p>
                      </div>
                      <section className="public-quarter-panel public-quarter-evaluations">
                        <header><div><h4>Evaluaciones</h4><small>Ejemplos de evaluaciones</small></div><span>+ Añadir</span></header>
                        <article><div><b>Diseñando la Idea</b><small>Tarea · 10% · 30 sept</small></div><span className="is-done">Realizada</span></article>
                        <article><div><b>Reel</b><small>Tarea · 15% · 2 oct</small></div><span className="is-done">18/20</span></article>
                        <article><div><b>Parcial</b><small>Parcial · 15% · 16 oct</small></div><span className="is-pending">Pendiente</span></article>
                      </section>
                    </section>

                    <section className="public-quarter-story">
                      <div className="public-quarter-story-copy">
                        <span>03 · SIMULACIONES</span>
                        <h4>Compara posibles resultados</h4>
                        <p>Guarda escenarios de notas para saber cómo cambiaría tu promedio sin alterar las evaluaciones reales.</p>
                      </div>
                      <section className="public-quarter-panel public-quarter-simulations">
                        <header><div><h4>Simulaciones guardadas</h4><small>Prueba otros escenarios</small></div><span>Crear</span></header>
                        <article className="public-quarter-simulation-name"><b>Me va muy bien</b><small>7 notas</small></article>
                        <div><span>Reel <small>15% de la materia</small></span><strong>20/20</strong></div>
                        <div><span>Parcial <small>15% de la materia</small></span><strong className="is-low">6/20</strong></div>
                        <footer><span>Total acumulado</span><b>16.05 / 20</b></footer>
                      </section>
                    </section>

                    <section className="public-quarter-story is-reversed">
                      <div className="public-quarter-story-copy">
                        <span>04 · CALENDARIO</span>
                        <h4>Ten presentes tus fechas</h4>
                        <p>Ubica entregas y evaluaciones en el calendario mensual. Cada color representa una materia.</p>
                      </div>
                      <section className="public-quarter-panel public-quarter-calendar">
                        <header><div><h4>Calendario de evaluaciones</h4><small>Octubre 2026</small></div><span>‹ Hoy ›</span></header>
                        <div className="public-quarter-calendar-grid" role="grid" aria-label="Calendario de muestra de octubre de 2026">
                          {["L", "M", "X", "J", "V", "S", "D"].map((day, index) => <b role="columnheader" key={`${day}-${index}`}>{day}</b>)}
                          {sampleQuarterWeeks.flatMap((week, weekIndex) => week.map((day, dayIndex) => (
                            <span role="gridcell" aria-label={day ? `${day} de octubre${sampleQuarterEvents[day] ? ", con evaluaciones" : ""}` : undefined} className={day ? "" : "is-empty"} key={`${weekIndex}-${dayIndex}`}>
                              {day && <>{day}<i>{(sampleQuarterEvents[day] ?? []).map((eventClass, eventIndex) => <em className={eventClass} key={`${eventClass}-${eventIndex}`} />)}</i></>}
                            </span>
                          )))}
                        </div>
                        <div className="public-quarter-calendar-legend"><span><i className="event-clay" />Parcial</span><span><i className="event-gold" />Tarea</span><span><i className="event-teal" />Actividad</span><span><i className="event-blue" />Quiz</span></div>
                      </section>
                    </section>

                    <section className="public-quarter-story">
                      <div className="public-quarter-story-copy">
                        <span>05 · HORARIO</span>
                        <h4>Planifica tu semana</h4>
                        <p>Asigna materias a días, bloques y salones, y descarga el horario como imagen PNG.</p>
                      </div>
                      <section className="public-quarter-panel public-quarter-schedule">
                        <header><div><h4>Horario de clases</h4><small>Bloques por día y salón</small></div><span>PNG ↓</span></header>
                        <div className="public-quarter-schedule-grid">
                          <b>Hora</b>{[["Mon", "L"], ["Tue", "M"], ["Wed", "X"], ["Thu", "J"], ["Fri", "V"]].map(([key, label]) => <b key={key}>{label}</b>)}
                          {sampleQuarterSchedule.flatMap((row) => [
                            <span className="public-quarter-time" key={`${row.time}-time`}>{row.time}</span>,
                            ...["Mon", "Tue", "Wed", "Thu", "Fri"].map((day) => {
                              const subject = row.days[day];
                              return subject
                                ? <span className={`public-quarter-class-cell is-${subject[1]}`} key={`${row.time}-${day}`}>{subject[0]}</span>
                                : <span className="public-quarter-empty-cell" key={`${row.time}-${day}`}>·</span>;
                            }),
                          ])}
                        </div>
                      </section>
                    </section>
                  </div>
                )}
                {feature.previewType === "materials" && (
                  <div className="public-materials-preview">
                    <section className="public-materials-filters" aria-label="Ejemplo de filtros de materiales">
                      <div className="public-materials-search"><span>BÚSQUEDA</span><div>Buscar material… <i aria-hidden="true">⌕</i></div></div>
                      <div className="public-materials-filter-field is-format"><span>TIPO</span><div><b>Todos</b><i aria-hidden="true">⌄</i></div></div>
                      <div className="public-materials-filter-field"><span>NIVEL</span><div><b>Todos</b><i aria-hidden="true">⌄</i></div></div>
                      <div className="public-materials-filter-field"><span>MATERIA</span><div><b>Todas las materias</b><i aria-hidden="true">⌄</i></div></div>
                      <div className="public-materials-filter-field"><span>ORDEN</span><div><b>Recientes</b><i aria-hidden="true">⌄</i></div></div>
                      <button type="button" disabled>Quitar todos los filtros</button>
                    </section>

                    <div className="public-materials-card-grid" aria-label="Ejemplos de tarjetas de materiales">
                      <article className="public-material-card">
                        <div className="public-material-cover is-pdf"><span className="public-material-access is-free">✓ Libre</span><i aria-hidden="true">∫</i><b aria-hidden="true">▤</b></div>
                        <div className="public-material-card-body"><span className="public-material-format">PDF</span><h4>Proyecto Modelación de Sistemas de Redes (2026)</h4><div className="public-material-card-tags"><span>Modelación de Sistemas en Redes</span><b className="is-free">Gratis</b></div><small><i>★★★★★</i> 0.0 (0) · 0 vistas</small><div className="public-material-card-actions"><span>Editar</span><span>Marcar</span></div></div>
                      </article>
                      <article className="public-material-card">
                        <div className="public-material-cover is-partial"><span className="public-material-access is-free">✓ Libre</span><i aria-hidden="true">∑</i><b aria-hidden="true">▤</b></div>
                        <div className="public-material-card-body"><span className="public-material-format">Parcial</span><h4>Parcial #2 (Modelo 1) - 2023</h4><div className="public-material-card-tags"><span>Algoritmos y Programación</span><b className="is-free">Gratis</b></div><small><i>★★★★★</i> 0.0 (0) · 0 vistas</small><div className="public-material-card-actions"><span>Editar</span><span>Marcar</span></div></div>
                      </article>
                      <article className="public-material-card is-pro">
                        <div className="public-material-cover is-guide"><span className="public-material-access is-pro">✓ Desbloqueado</span><i aria-hidden="true">⌁</i><b aria-hidden="true">▧</b></div>
                        <div className="public-material-card-body"><span className="public-material-format">Guía</span><h4>Guía de la Clase #4: Aleatoriedad en Simulación</h4><div className="public-material-card-tags"><span>Simulación</span><b className="is-pro">Pro · 15 Sybits</b></div><small><i>★★★★★</i> 0.0 (0) · 2 vistas</small><div className="public-material-card-actions"><span>Editar</span><span>Marcar</span></div></div>
                      </article>
                    </div>

                    <div className="public-materials-explainer">
                      <section className="public-material-types" aria-labelledby="public-material-types-title">
                        <header><span>FORMATOS DISPONIBLES</span><h4 id="public-material-types-title">Cada tipo, una forma de estudiar</h4><p>Filtra la biblioteca para encontrar el recurso adecuado para tu repaso.</p></header>
                        <div className="public-material-type-list">
                          <article><b>Guía</b><span>Explicaciones y pasos para estudiar un tema.</span></article>
                          <article><b>Formulario</b><span>Fórmulas, reglas y referencias rápidas.</span></article>
                          <article><b>Resumen</b><span>Ideas y conceptos esenciales sintetizados.</span></article>
                          <article><b>Parcial</b><span>Exámenes y ejercicios de preparación.</span></article>
                          <article><b>Quiz</b><span>Preguntas breves para comprobar lo aprendido.</span></article>
                          <article><b>Taller</b><span>Problemas prácticos para resolver.</span></article>
                          <article><b>Cuaderno de ejercicios</b><span>Práctica guiada con varios ejercicios.</span></article>
                          <article><b>PDF</b><span>Documentos y libros de consulta.</span></article>
                          <article><b>Presentación</b><span>Diapositivas que suelen corresponder a las clases de los profesores.</span></article>
                          <article><b>Video</b><span>Contenido audiovisual para repasar los temas.</span></article>
                        </div>
                      </section>
                      <section className="public-material-access-info" aria-labelledby="public-material-access-title">
                        <header><span>NIVELES DE ACCESO</span><h4 id="public-material-access-title">Recursos para cada etapa</h4></header>
                        <article className="is-free"><span>GRATIS</span><h5>Materiales de las carreras</h5><p>Recursos compartidos en el Drive de cada carrera, disponibles para consultar sin costo.</p></article>
                        <article className="is-pro"><span>PRO</span><h5>Contenido adicional de Synapse</h5><p>Materiales extra de calidad profesional provisionados por Synapse.</p><strong>15 Sybits por material</strong></article>
                      </section>
                    </div>
                  </div>
                )}
                {feature.previewType === "tools" && (
                  <div className="public-tools-preview">
                    <header className="public-tools-preview-header">
                      <h4>Operaciones algebraicas</h4>
                      <span className="public-tools-beta-badge">BETA</span>
                      <div><span>Matemática Básica</span><span>Distributiva y Productos Notables</span></div>
                    </header>
                    <div className="public-tools-workspace">
                      <section className="public-tools-input-panel" aria-label="Ejemplo de entrada de operación algebraica">
                        <label>QUÉ VAS A ESCRIBIR<span className="public-tools-example-select"><span>Suma por diferencia: (a − b)(a + b)</span><i aria-hidden="true">⌄</i></span></label>
                        <label>EXPRESIÓN<span className="public-tools-expression">(x-5)(x+5)</span></label>
                        <div className="public-tools-symbols" aria-label="Símbolos disponibles">
                          {["+", "−", "×", "^", "/", "(", ")", "[", "]", "{", "}", "x", "a", "b"].map((symbol) => <span key={symbol}>{symbol}</span>)}
                        </div>
                        <p>Puedes escribir números, fracciones, letras, signos, potencias y agrupadores.</p>
                        <span className="public-tools-example-action">Generar ejemplo de prueba</span>
                        <small>Ejemplo cargado: suma por diferencia</small>
                        <span className="public-tools-clear-action">Borrar expresión</span>
                      </section>
                      <section className="public-tools-result-panel" aria-label="Resultado algebraico explicado paso a paso">
                        <div className="public-tools-result-tags"><span>Suma por diferencia</span><span>x² − 25</span></div>
                        <article className="public-tools-result-card"><b>Resultado</b><strong>(x − 5)(x + 5) = x² − 25</strong></article>
                        <h5>Explicación paso a paso</h5>
                        <article><b>1. Usamos el producto notable</b><strong>(a − b)(a + b) = a² − b²</strong></article>
                        <article><b>2. Elevamos cada término al cuadrado</b><strong>(x)² − (5)²</strong></article>
                        <article><b>3. Resultado simplificado</b><strong>x² − 25</strong></article>
                      </section>
                    </div>
                  </div>
                )}
                {feature.previewType === "professors" && (
                  <div className="public-professors-preview">
                    <div className="public-professors-anonymity"><b>Evaluaciones anónimas</b><span>No se muestra ni se guarda tu correo junto a la encuesta. Las respuestas se presentan sin datos que identifiquen a quien la realizó.</span></div>
                    <nav className="public-professors-tabs" aria-label="Secciones de profesores"><b className="is-active">Profesores</b><b>Tabla de clasificación</b></nav>
                    <section className="public-professors-filters" aria-label="Filtros de profesores">
                      <label className="is-search"><span>BUSCAR</span><div><span>Nombre del profesor o materia</span><i aria-hidden="true">⌕</i></div></label>
                      <label><span>CARRERA</span><div><span>Toda la universidad</span><i aria-hidden="true">⌄</i></div></label>
                      <label><span>MATERIA</span><div><span>Todas las materias</span><i aria-hidden="true">⌄</i></div></label>
                    </section>
                    <div className="public-professors-pagination"><span><b>MOSTRANDO</b> 1–20 de 129</span><div><i>Anterior</i><i>Página 1 de 7</i><i>Siguiente</i></div></div>
                    <section className="public-professors-ranking" aria-label="Ejemplos de docentes y clasificación">
                      <article className="public-professor-card">
                        <span className="public-professor-rank">#1</span>
                        <div className="public-professor-main"><header><div><h4>Isaac Olivares</h4><p>BPTSP04 · Sistemas Operativos · FPTSP25 · Computación Emergente</p></div><div className="public-professor-score is-excellent"><b>Excelente profesor(a)</b><strong>36.0<small>/40</small></strong><span>1 encuesta</span></div></header>
                          <div className="public-professor-criteria"><div><span>Calidad de explicación</span><b>5.0<small>/5</small></b></div><div><span>Trato a estudiantes</span><b>5.0<small>/5</small></b></div><div><span>Realiza ejercicios</span><b>5.0<small>/5</small></b></div><div><span>Puntualidad</span><b>5.0<small>/5</small></b></div><div><span>Rapidez al calificar</span><b>5.0<small>/5</small></b></div><div><span>Calidad de corrección</span><b>3.0<small>/5</small></b></div><div><span>Evaluaciones acordes</span><b>4.0<small>/5</small></b></div><div><span>Dificultad adecuada</span><b>4.0<small>/5</small></b></div></div>
                        </div>
                      </article>
                      <article className="public-professor-card">
                        <span className="public-professor-rank is-second">#2</span>
                        <div className="public-professor-main"><header><div><h4>Aidaelena Smith</h4><p>BPTEN03 · Redes eléctricas I · FPTEN10 · Sistemas de Potencia I</p></div><div className="public-professor-score is-good"><b>Muy buen(a) profesor(a)</b><strong>33.0<small>/40</small></strong><span>2 encuestas</span></div></header>
                          <div className="public-professor-criteria"><div><span>Calidad de explicación</span><b>4.5<small>/5</small></b></div><div><span>Trato a estudiantes</span><b>4.0<small>/5</small></b></div><div><span>Realiza ejercicios</span><b>4.5<small>/5</small></b></div><div><span>Puntualidad</span><b>3.5<small>/5</small></b></div><div><span>Rapidez al calificar</span><b>4.0<small>/5</small></b></div><div><span>Calidad de corrección</span><b>4.0<small>/5</small></b></div><div><span>Evaluaciones acordes</span><b>4.0<small>/5</small></b></div><div><span>Dificultad adecuada</span><b>4.5<small>/5</small></b></div></div>
                        </div>
                      </article>
                    </section>
                    <section className="public-professor-profile" aria-label="Ejemplo de perfil y comentario anónimo">
                      <header><div><span>PERFIL DEL PROFESOR</span><h4>Isaac Olivares</h4><p>BPTSP04 · Sistemas Operativos · FPTSP25 · Computación Emergente</p></div><strong>36.0<small>/40</small></strong></header>
                      <div className="public-professor-profile-content">
                        <div className="public-professor-profile-overview"><b>Excelente profesor(a)</b><strong>36.0<small>/40</small></strong><span>Suma de promedios · 1 encuesta</span></div>
                        <div className="public-professor-profile-metrics"><div><span>Calidad de explicación</span><b>5.0/5</b></div><div><span>Trato a estudiantes</span><b>5.0/5</b></div><div><span>Ejercicios en clase</span><b>5.0/5</b></div><div><span>Puntualidad</span><b>5.0/5</b></div><div><span>Rapidez al calificar</span><b>5.0/5</b></div><div><span>Calidad de corrección</span><b>3.0/5</b></div><div><span>Evaluaciones acordes</span><b>4.0/5</b></div><div><span>Dificultad adecuada</span><b>4.0/5</b></div></div>
                      </div>
                      <section className="public-professor-comments"><header><div><h5>Comentarios y encuestas</h5><p>Las respuestas son anónimas y se muestran sin datos identificativos.</p></div><div><b>Editar mi evaluación</b><b>Borrar mi evaluación</b></div></header>
                        <article className="public-professor-review"><header><b>Encuesta anónima</b><span>6 oct. 2026</span></header><p>“Tremendo profesor”</p><div><span>Calidad de explicación <b>5/5 ★</b></span><span>Trato a estudiantes <b>5/5 ★</b></span><span>Ejercicios en clase <b>5/5 ★</b></span><span>Puntualidad <b>5/5 ★</b></span><span>Rapidez al entregar calificaciones <b>5/5 ★</b></span><span>Calidad de corrección <b>3/5 ★</b></span><span>Evaluaciones acordes <b>4/5 ★</b></span><span>Dificultad adecuada <b>4/5 ★</b></span></div></article>
                      </section>
                    </section>
                  </div>
                )}
              </aside>
            </section>
          ))}
        </div>
      </section>

      <section className="public-balance-section public-packages-section" id="public-access" aria-labelledby="public-balance-title">
        <header className="public-packages-heading">
          <div className="public-balance-copy">
            <p className="eyebrow">Paquetes Synapse</p>
            <h2 id="public-balance-title">Elige tu paquete de Sybits</h2>
            <p>Todos son de pago único e incluyen Sybits y usos de seguimiento de materias.</p>
          </div>
          <div className="public-packages-callout"><img src={sybitsIconUrl} alt="" aria-hidden="true" /><span>Desbloquea materiales Pro y herramientas cuando los necesites.</span></div>
        </header>
        <div className="public-package-list" aria-label="Paquetes disponibles">
          {TOKEN_PACKAGES.map((plan) => (
            <article className={`public-package-row${plan.id === "pro" ? " is-highlighted" : ""}`} key={plan.id}>
              <h3>{plan.name}</h3>
              <div className="public-package-metric"><span>Pago único</span><strong>{formatPackageUsd(plan.priceUsd)}</strong></div>
              <div className="public-package-metric"><span>Sybits</span><strong>{plan.sybits.toLocaleString("es-VE")}</strong></div>
              <div className="public-package-metric"><span>Seguimiento de materias</span><strong>{plan.subjectUses}</strong></div>
              <button type="button" aria-label={`Ver detalles del paquete ${plan.name}`} onClick={() => onAuthClick("signUp")}>Ver detalles</button>
            </article>
          ))}
        </div>
        <div className="public-package-notes">
          <article><span className="public-balance-icon is-sybits"><img src={sybitsIconUrl} alt="" aria-hidden="true" /></span><div><strong>¿Para qué sirven los Sybits?</strong><p>Desbloquea materiales Pro por 15 Sybits cada uno y herramientas por 30 Sybits. Los materiales y herramientas desbloqueados quedan disponibles hasta el reinicio trimestral.</p></div></article>
          <article><span className="public-balance-icon is-green" aria-hidden="true">✓</span><div><strong>Usos de seguimiento</strong><p>Elegir materias no consume usos. Se descuenta uno al activar su seguimiento en Trimestre; los usos que no gastes se conservan para próximos períodos.</p></div></article>
        </div>
      </section>

      <section className="public-auth-strip" aria-label="Crear cuenta en Synapse">
        <div>
          <span className="section-kicker">Empieza ahora</span>
          <h2>Organiza tu carrera con Synapse.</h2>
          <p>Crea una cuenta gratuita y configura las materias que quieres tener a mano.</p>
        </div>
        <div className="hero-actions">
          <button className="primary-action" type="button" onClick={() => onAuthClick("signUp")}>
            Crear cuenta gratis
          </button>
          <button className="secondary-action" type="button" onClick={() => onAuthClick("signIn")}>
            Iniciar sesión
          </button>
        </div>
      </section>
      <LegalLinks className="public-legal-links" />
    </main>
  );
}
