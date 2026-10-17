import { useEffect, useRef, useState } from "react";
import logoUrl from "../../Synapse.svg";
import sybitsIconUrl from "../../Sybits.svg";

const navItems = [
  ["landing", "Inicio"],
  ["career", "Flujograma"],
  ["quarter", "Trimestre"],
  ["materials", "Materiales"],
  ["tools", "Herramientas"],
  ["plans", "Saldo", "non-admin"],
  ["users", "Usuarios", "admin"],
  ["payments", "Pagos", "admin"],
  ["professors", "Profesores"],
  ["profile", "Perfil"],
];

export function AppShell({ currentRoute, onNavigate, theme, onThemeChange, isAdmin = false, pendingPaymentCount = 0, showSybitsBalance = false, sybitsBalance }) {
  const isDark = theme === "dark";
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuMounted, setMenuMounted] = useState(false);
  const menuCloseTimerRef = useRef(null);
  const shellRef = useRef(null);
  const visibleNavItems = navItems.filter(([, , scope]) => {
    if (scope === "admin") return isAdmin;
    if (scope === "non-admin") return !isAdmin;
    return true;
  });

  function clearMenuCloseTimer() {
    if (!menuCloseTimerRef.current) return;
    window.clearTimeout(menuCloseTimerRef.current);
    menuCloseTimerRef.current = null;
  }

  function openMenu() {
    clearMenuCloseTimer();
    setMenuMounted(true);
    window.requestAnimationFrame(() => setMenuOpen(true));
  }

  function closeMenu() {
    clearMenuCloseTimer();
    setMenuOpen(false);
    menuCloseTimerRef.current = window.setTimeout(() => {
      setMenuMounted(false);
      menuCloseTimerRef.current = null;
    }, 280);
  }

  function toggleMenu() {
    if (menuOpen) {
      closeMenu();
      return;
    }
    openMenu();
  }

  function handleRouteClick(event, route) {
    if (!onNavigate || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(route);
  }

  useEffect(() => {
    if (menuMounted || menuOpen) closeMenu();
  }, [currentRoute]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    function handleOutsidePointer(event) {
      if (!shellRef.current?.contains(event.target)) closeMenu();
    }
    document.addEventListener("pointerdown", handleOutsidePointer);
    return () => document.removeEventListener("pointerdown", handleOutsidePointer);
  }, [menuOpen]);

  useEffect(() => () => clearMenuCloseTimer(), []);

  return (
    <header ref={shellRef} className={`app-shell${isAdmin ? " is-admin" : ""}${menuOpen ? " is-menu-open" : ""}`}>
      <a className="brand" href="#landing" aria-label="Synapse Academia" onClick={(event) => handleRouteClick(event, "landing")}>
        <img className="brand-logo" src={logoUrl} alt="" aria-hidden="true" />
        <span>
          <strong>Synapse Academia</strong>
          <small>Estudio universitario premium</small>
        </span>
      </a>

      <button
        className="mobile-menu-button"
        type="button"
        aria-label={menuOpen ? "Cerrar menu" : "Abrir menu"}
        aria-expanded={menuOpen}
        aria-controls="primary-navigation"
        onClick={toggleMenu}
      >
        <span aria-hidden="true" />
        <span aria-hidden="true" />
        <span aria-hidden="true" />
      </button>

      <nav className="nav-tabs" aria-label="Vistas principales">
        {visibleNavItems.map(([route, label]) => (
          <a key={route} href={`#${route}`} data-route={route} className={currentRoute === route ? "is-active" : ""} onClick={(event) => handleRouteClick(event, route)}>
            <span>{label}</span>
            {route === "tools" && <span className="nav-beta-badge">Beta</span>}
            {route === "payments" && pendingPaymentCount > 0 && (
              <strong className="nav-notification-badge">{pendingPaymentCount}</strong>
            )}
          </a>
        ))}
        {showSybitsBalance && !isAdmin && <SybitsBalance balance={sybitsBalance} />}
      </nav>

      <nav
        id="primary-navigation"
        className={menuOpen ? "mobile-nav-menu is-visible" : "mobile-nav-menu"}
        aria-label="Vistas principales móviles"
        aria-hidden={!menuMounted || !menuOpen}
      >
        {visibleNavItems.map(([route, label]) => (
          <a key={route} href={`#${route}`} data-route={route} className={currentRoute === route ? "is-active" : ""} onClick={(event) => handleRouteClick(event, route)}>
            <span>{label}</span>
            {route === "tools" && <span className="nav-beta-badge">Beta</span>}
            {route === "payments" && pendingPaymentCount > 0 && (
              <strong className="nav-notification-badge">{pendingPaymentCount}</strong>
            )}
          </a>
        ))}
        {showSybitsBalance && !isAdmin && <SybitsBalance balance={sybitsBalance} />}
      </nav>

      <button
        className="theme-toggle"
        type="button"
        aria-label={isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
        aria-pressed={isDark}
        title={isDark ? "Modo claro" : "Modo oscuro"}
        onClick={() => onThemeChange?.(isDark ? "light" : "dark")}
      >
        <span className="theme-toggle-track" aria-hidden="true">
          <span className="theme-toggle-thumb">
            <span className="theme-toggle-sun" />
            <span className="theme-toggle-moon" />
          </span>
        </span>
      </button>
    </header>
  );
}

function SybitsBalance({ balance }) {
  const displayBalance = balance === "Ilimitados" ? balance : balance === undefined || balance === null ? "…" : Number(balance).toLocaleString("es-VE");
  const label = balance === undefined || balance === null
    ? "Cargando saldo de Sybits"
    : `${displayBalance} Sybits disponibles`;
  return <span className="plan-expiration sybits-balance" aria-label={label} title={label}>
    <img src={sybitsIconUrl} alt="" aria-hidden="true" />
    <span>
      <small>Sybits</small>
      <strong>{displayBalance}</strong>
    </span>
  </span>;
}
