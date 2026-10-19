import sybitsIconUrl from "../../Sybits.svg";

export function LandingView({
  currentUser,
  sybitsBalance,
  subjectUseBalance,
  selectedSubjectCount = 0,
  isCollaborator = false,
  isLibre = false,
  isAdmin = false,
}) {
  const firstName = currentUser?.firstName?.trim().split(/\s+/)[0] || "";
  const subjectSetupHref = selectedSubjectCount > 0 ? "#quarter" : "#profile";

  return (
    <section className="home-workspace workspace">
      <section className="home-hero">
        <div className="home-hero-copy">
          <p className="eyebrow">Tu espacio académico</p>
          <h1>{firstName ? `Hola, ${firstName}.` : "Hola."}</h1>
          <p>
            Organiza tu carrera, prepara el trimestre y encuentra lo que necesitas para estudiar en un solo lugar.
          </p>
          <div className="hero-actions">
            <a className="primary-action home-hero-action home-hero-action-quarter" href={subjectSetupHref}>
              {selectedSubjectCount > 0 ? "Abrir trimestre" : "Configurar mis materias"}
            </a>
            <a className="secondary-action home-hero-action home-hero-action-materials" href="#materials">Explorar materiales</a>
            <a className="secondary-action home-hero-action home-hero-action-career" href="#career">Abrir flujograma</a>
            <a className="secondary-action home-hero-action home-hero-action-professors" href="#professors">Ver profesores</a>
          </div>
        </div>

        <aside className={isCollaborator || isLibre ? "home-balance-card is-collaborator" : "home-balance-card"}>
          <span className="home-balance-kicker">{isAdmin ? "Cuenta" : isCollaborator ? "Acceso incluido" : "Tu saldo"}</span>
          {isAdmin ? (
            <strong className="home-balance-title">Administración</strong>
          ) : isCollaborator ? (
            <>
              <strong className="home-balance-title">Colaborador</strong>
              <p>Tienes Sybits y usos de seguimiento ilimitados, además de acceso a materiales Pro y herramientas.</p>
            </>
          ) : (
            <>
              <div className="home-balance-stat">
                <span className="home-balance-label"><img src={sybitsIconUrl} alt="" aria-hidden="true" />Sybits</span>
                <strong>{isLibre ? "Ilimitados" : sybitsBalance ?? "—"}</strong>
              </div>
              <div className="home-balance-stat">
                <span>Usos de seguimiento disponibles</span>
                <strong>{isLibre ? "Ilimitados" : subjectUseBalance ?? "—"}</strong>
              </div>
              <p>{selectedSubjectCount} materias configuradas para el trimestre</p>
            </>
          )}
          {!isAdmin && (
            <a className="primary-action home-balance-action" href={isCollaborator ? "#profile" : "#plans"}>
              {isCollaborator ? "Revisar mi perfil" : "Ver paquetes y saldos"}
              <span aria-hidden="true">↗</span>
            </a>
          )}
        </aside>
      </section>

      <section className="home-section" aria-labelledby="home-shortcuts-title">
        <div className="home-section-heading">
          <div>
            <p className="eyebrow">Sigue desde aquí</p>
            <h2 id="home-shortcuts-title">Tu carrera, trimestre y recursos</h2>
          </div>
        </div>
        <div className="home-feature-grid">
          <a className="home-feature-card home-feature-quarter" href="#quarter">
            <span className="home-feature-number">01 · TRIMESTRE</span>
            <strong>Evalúa y planifica</strong>
            <small>Activa el seguimiento de materias, organiza evaluaciones, simulaciones, calendario y horario.</small>
            <span className="home-feature-link primary-action">Ir a Trimestre <b aria-hidden="true">→</b></span>
          </a>
          <a className="home-feature-card home-feature-career" href="#career">
            <span className="home-feature-number">02 · FLUJOGRAMA</span>
            <strong>Avanza en tu carrera</strong>
            <small>Consulta materias, requisitos y progreso de tu recorrido académico.</small>
            <span className="home-feature-link primary-action">Ver flujograma <b aria-hidden="true">→</b></span>
          </a>
          <a className="home-feature-card home-feature-materials" href="#materials">
            <span className="home-feature-number">03 · MATERIALES</span>
            <strong>Estudia por materia</strong>
            <small>Encuentra guías, PDFs, presentaciones y videos de las materias que tienes seleccionadas.</small>
            <span className="home-feature-link primary-action">Abrir materiales <b aria-hidden="true">→</b></span>
          </a>
          <a className="home-feature-card home-feature-tools" href="#tools">
            <span className="home-feature-number">04 · HERRAMIENTAS</span>
            <strong>Resuelve y practica</strong>
            <small>{isCollaborator ? "Accede a herramientas académicas para tus materias sin gastar Sybits." : "Usa herramientas académicas disponibles para tus materias; las herramientas Pro se desbloquean con Sybits."}</small>
            <span className="home-feature-link primary-action">Ver herramientas <b aria-hidden="true">→</b></span>
          </a>
          <a className="home-feature-card home-feature-professors" href="#professors">
            <span className="home-feature-number">05 · PROFESORES</span>
            <strong>Comparte tu experiencia</strong>
            <small>Consulta y aporta valoraciones de profesores y cursos.</small>
            <span className="home-feature-link primary-action">Ver profesores <b aria-hidden="true">→</b></span>
          </a>
          {!isAdmin && !isCollaborator && (
            <a className="home-feature-card home-feature-plans" href="#plans">
              <span className="home-feature-number">06 · PAQUETES</span>
              <strong>Amplía tus saldos</strong>
              <small>Los paquetes son de pago único e incluyen Sybits y usos de seguimiento de materias.</small>
              <span className="home-feature-link primary-action">Conocer paquetes <b aria-hidden="true">→</b></span>
            </a>
          )}
        </div>
      </section>
    </section>
  );
}
