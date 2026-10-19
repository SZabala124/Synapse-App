import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { useAction, useConvex, useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { FLOW_CATALOG_VERSION } from "../convex/flowData";
import { flowPeriods, subjects } from "./data/demoData";
import { loadJson, saveJson } from "./utils/localStore";
import { clearConvexCache, getConvexCacheMeta, readConvexCache, writeConvexCache } from "./utils/convexCache";
import { useCachedConvexQuery } from "./hooks/useCachedConvexQuery";
import { useMaterialCatalog } from "./hooks/useMaterialCatalog";
import { configureMaterialFileActions, deleteMaterialFile, uploadMaterialImage, uploadMaterialPdf } from "./services/materialFiles";
import { isSupabaseConfigured, supabase } from "./lib/supabaseClient";
import { AppShell } from "./components/AppShell";
import { AuthPanel } from "./components/AuthPanel";
import { LegalLinks } from "./components/LegalDocuments";
import { LandingView } from "./views/LandingView";
import { FlowView } from "./views/FlowView";
import { MaterialsView } from "./views/MaterialsView";
import { ProfileView } from "./views/ProfileView";
import { PublicLanding } from "./views/PublicLanding";
import { ToolsView } from "./views/ToolsView";
import { ProfessorsView } from "./views/ProfessorsView";
import { PlansView } from "./views/PlansView";
import { PaymentsView } from "./views/PaymentsView";
import { QuarterView } from "./views/QuarterView";
import { UsersView } from "./views/UsersView";
import { matchesFuzzySearch } from "./utils/fuzzySearch";
import logoUrl from "../Synapse.svg";

const STORAGE_KEY = "synapse-academia-react-cache-v2";
const SESSION_KEY = "synapse-academia-local-session-v1";
const LOCAL_USERS_KEY = "synapse-academia-local-users-v1";
const THEME_KEY = "synapse-academia-theme-v1";
const ADMIN_EMAIL_FALLBACKS = (import.meta.env.VITE_ADMIN_EMAILS || "")
  .split(",")
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

const defaultState = {
  flowStatuses: {},
  materials: [],
};

export default function App({ convexEnabled = false }) {
  const [authRequested, setAuthRequested] = useState(false);
  const [authMode, setAuthMode] = useState("signIn");
  const [currentUser, setCurrentUser] = useState(null);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryError, setRecoveryError] = useState("");
  const [loadingUser, setLoadingUser] = useState(null);
  const signupInProgressRef = useRef(false);
  const [theme, setTheme] = useState(() => {
    const savedTheme = window.localStorage.getItem(THEME_KEY);
    if (savedTheme === "light" || savedTheme === "dark") return savedTheme;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    const modalSelector = [
      ".course-detail-overlay",
      ".requirement-notice-overlay",
      ".legal-modal-overlay",
      ".quarter-evaluation-backdrop",
      ".quarter-modal-backdrop",
      ".professor-overlay",
      ".professor-delete-overlay",
    ].join(",");

    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const removedNode of record.removedNodes) {
          if (!(removedNode instanceof HTMLElement) || removedNode.closest(".modal-exit-ghost")) continue;
          const overlays = [];
          if (removedNode.matches(modalSelector)) overlays.push(removedNode);
          overlays.push(...removedNode.querySelectorAll(modalSelector));
          const outermostOverlays = overlays.filter((overlay) => !overlays.some((other) => other !== overlay && other.contains(overlay)));

          for (const overlay of outermostOverlays) {
            if (overlay.classList.contains("modal-exit-ghost") || overlay.dataset.modalExitStarted) continue;
            overlay.dataset.modalExitStarted = "true";
            const ghost = overlay.cloneNode(true);
            ghost.classList.add("modal-exit-ghost");
            ghost.setAttribute("aria-hidden", "true");
            ghost.setAttribute("inert", "");
            ghost.removeAttribute("id");
            ghost.querySelectorAll("[id]").forEach((element) => element.removeAttribute("id"));
            document.body.append(ghost);
            window.setTimeout(() => ghost.remove(), 260);
          }
        }
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    window.localStorage.removeItem(SESSION_KEY);
    window.localStorage.removeItem(LOCAL_USERS_KEY);
    if (!isSupabaseConfigured || !supabase) return undefined;

    let active = true;
    const callbackHash = new URLSearchParams(window.location.hash.slice(1));
    const callbackQuery = new URLSearchParams(window.location.search);
    const callbackTokenHash = callbackHash.get("token_hash") || callbackQuery.get("token_hash");
    const callbackType = callbackHash.get("type") || callbackQuery.get("type");
    const pendingRecoveryToken = Boolean(callbackTokenHash && callbackType === "recovery");
    const callbackError = callbackHash.get("error_description")
      || callbackQuery.get("error_description")
      || callbackHash.get("error")
      || callbackQuery.get("error")
      || callbackHash.get("error_code")
      || callbackQuery.get("error_code");
    const recoveryFromUrl = callbackHash.get("type") === "recovery"
      || callbackQuery.get("type") === "recovery"
      || Boolean(callbackTokenHash)
      // PKCE callbacks use a one-time `code` query parameter instead of recovery tokens in the hash.
      || callbackQuery.has("code")
      // Supabase reports expired/invalid email links in the URL fragment or query string.
      || Boolean(callbackError);
    let handlingPasswordRecovery = recoveryFromUrl;
    const openRecovery = (ready = true) => {
      handlingPasswordRecovery = true;
      setRecoveryMode(true);
      setRecoveryError("");
      setCurrentUser(null);
      setAuthRequested(true);
      setAuthMode("recoveryPassword");
      if (ready) setAuthReady(true);
    };
    if (recoveryFromUrl) openRecovery(false);
    const applySession = (session) => {
      if (!active || signupInProgressRef.current) return;
      const user = session?.user;
      const email = user?.email?.toLowerCase();
      const sessionCreatedAt = Date.parse(user?.created_at) || Date.now();
      setCurrentUser((current) => {
        if (!email) return null;
        if (current?.email === email) {
          return current.createdAt === sessionCreatedAt ? current : { ...current, createdAt: sessionCreatedAt };
        }
        return { email, createdAt: sessionCreatedAt };
      });
      setAuthReady(true);
    };
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (recoveryFromUrl) {
        openRecovery();
        if (callbackError || error || (!data.session && !pendingRecoveryToken)) {
          setRecoveryError(callbackError || "No se pudo validar el enlace. Solicita uno nuevo y ábrelo una sola vez desde el correo más reciente.");
        }
        // Keep a direct recovery token hash until the user explicitly submits the new password.
        if (!pendingRecoveryToken) {
          const cleanUrl = new URL(window.location.href);
          ["code", "type", "token_hash", "error", "error_code", "error_description"].forEach((key) => cleanUrl.searchParams.delete(key));
          cleanUrl.hash = "";
          window.history.replaceState({}, document.title, `${cleanUrl.pathname}${cleanUrl.search}`);
        }
        return;
      }
      applySession(data.session);
    }).catch(() => {
      if (!active) return;
      if (recoveryFromUrl) {
        openRecovery();
        if (!pendingRecoveryToken) setRecoveryError(callbackError || "No se pudo validar el enlace. Solicita uno nuevo y ábrelo una sola vez desde el correo más reciente.");
      } else {
        setAuthReady(true);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        handlingPasswordRecovery = true;
        setRecoveryMode(true);
        setCurrentUser(null);
        if (recoveryFromUrl) openRecovery();
        return;
      }
      if (event === "SIGNED_IN") {
        window.history.replaceState(
          window.history.state,
          "",
          `${window.location.pathname}${window.location.search}#landing`,
        );
      }
      if (!handlingPasswordRecovery) applySession(session);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  function openAuth(mode) {
    window.scrollTo({ top: 0, behavior: "smooth" });
    setAuthMode(mode);
    setAuthRequested(true);
  }

  function handleAuthSuccess(user) {
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${window.location.search}#landing`,
    );
    setAuthRequested(false);
    setLoadingUser(user);
    window.setTimeout(() => {
      setCurrentUser(user);
      setLoadingUser(null);
    }, 1400);
  }

  async function handleSignOut() {
    if (supabase) await supabase.auth.signOut({ scope: "local" });
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${window.location.search}`,
    );
    window.scrollTo(0, 0);
    window.localStorage.removeItem(SESSION_KEY);
    window.localStorage.removeItem(LOCAL_USERS_KEY);
    setCurrentUser(null);
    setLoadingUser(null);
    setAuthRequested(false);
  }

  if (!authReady) return <AppLoader />;

  if (loadingUser) {
    return <AppLoader />;
  }

  if (currentUser) {
    return (
      <AuthenticatedApp
        currentUser={currentUser}
        convexEnabled={convexEnabled}
        theme={theme}
        onThemeChange={setTheme}
        onUserUpdate={setCurrentUser}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <>
      {authRequested ? (
        <AuthPanel initialMode={authMode} initialError={recoveryError} onBack={recoveryMode ? undefined : () => setAuthRequested(false)} onSignupStarted={() => { signupInProgressRef.current = true; }} onSignupFailed={() => { signupInProgressRef.current = false; }} onAuthSuccess={(user) => {
          signupInProgressRef.current = false;
          setRecoveryMode(false);
          handleAuthSuccess(user);
        }} convexEnabled={convexEnabled} />
      ) : (
        <PublicLanding onAuthClick={openAuth} theme={theme} onThemeChange={setTheme} />
      )}
    </>
  );
}

function AppLoader() {
  return (
    <main className="auth-screen app-loader-screen" aria-live="polite" aria-busy="true">
      <section className="auth-card app-loader-card">
        <div className="loader-logo-mark">
          <img src={logoUrl} alt="" aria-hidden="true" />
          <span className="loader-orbit" />
        </div>
        <p className="eyebrow">Synapse Academia</p>
        <h1>Preparando tu biblioteca</h1>
        <p>Cargando materiales, flujograma y preferencias locales.</p>
        <div className="loader-bar" aria-hidden="true">
          <span />
        </div>
      </section>
    </main>
  );
}

function AuthenticatedApp({ currentUser, convexEnabled, theme, onThemeChange, onUserUpdate, onSignOut }) {
  const [route, setRoute] = useState(() => window.location.hash.replace("#", "") || "landing");
  const routeRef = useRef(route);
  const [appState, setAppState] = useState(() => loadJson(STORAGE_KEY, defaultState));
  const [toast, setToast] = useState("");
  const [subjectSelectionOpen, setSubjectSelectionOpen] = useState(false);
  const [materialSearch, setMaterialSearch] = useState("");
  const [materialFormat, setMaterialFormat] = useState("Todos");
  const [materialLevel, setMaterialLevel] = useState("Todos");
  const [materialSubject, setMaterialSubject] = useState("Todas");
  const [materialSort, setMaterialSort] = useState("Recientes");
  const [materialSavedOnly, setMaterialSavedOnly] = useState(false);
  const [toolSearch, setToolSearch] = useState("");
  const [toolSubject, setToolSubject] = useState("Todas");
  const [toolSort, setToolSort] = useState("Recientes");
  const [toolLimit, setToolLimit] = useState(6);
  const createMaterialUpload = useAction(api.storageActions.createUpload);
  const createMaterialDownload = useAction(api.storageActions.createDownload);
  const removeMaterialStorage = useAction(api.storageActions.remove);
  const subjectSelection = useQuery(api.users.getSubjectSelection, convexEnabled ? { email: currentUser.email } : "skip");
  const entitlements = useQuery(api.users.getEntitlements, convexEnabled ? { email: currentUser.email } : "skip");
  const pendingPayment = useQuery(api.payments.myPending, convexEnabled ? { userEmail: currentUser.email } : "skip");
  const saveSubjectSelection = useMutation(api.users.saveSubjectSelection);
  const currentUserWithSubjectSelection = useMemo(() => ({
    ...currentUser,
    plan: entitlements?.plan ?? subjectSelection?.plan ?? currentUser.plan ?? "free",
    userType: entitlements?.userType ?? subjectSelection?.userType ?? currentUser.userType ?? "user",
    selectedSubjectCodes: subjectSelection?.selectedSubjectCodes ?? currentUser.selectedSubjectCodes ?? [],
    subjectUseBalance: entitlements?.subjectUseBalance ?? subjectSelection?.subjectUseBalance ?? currentUser.subjectUseBalance,
  }), [currentUser, entitlements?.plan, entitlements?.subjectUseBalance, entitlements?.userType, subjectSelection?.plan, subjectSelection?.selectedSubjectCodes, subjectSelection?.subjectUseBalance, subjectSelection?.userType]);
  const isAdminForMaterialAccess = subjectSelection?.userType === "admin" || ADMIN_EMAIL_FALLBACKS.includes(currentUser.email.toLowerCase());
  const isCollaborator = !isAdminForMaterialAccess && currentUserWithSubjectSelection.userType === "collaborator";
  const isLibre = !isAdminForMaterialAccess && currentUserWithSubjectSelection.userType === "libre";
  const canSeeAllCareerSubjects = isAdminForMaterialAccess;
  const canSeeAllMaterials = isAdminForMaterialAccess || isCollaborator;
  const pendingAdminPaymentCount = useQuery(api.payments.pendingCount, convexEnabled && isAdminForMaterialAccess ? { adminEmail: currentUser.email } : "skip");
  const isBlockedUser = convexEnabled && (subjectSelection?.userType === "blocked" || entitlements?.userType === "blocked");
  const showSybitsBalance = convexEnabled && !isAdminForMaterialAccess;

  const commitRouteChange = useCallback((nextRoute) => {
    if (routeRef.current === nextRoute) return;
    routeRef.current = nextRoute;
    if (typeof document.startViewTransition !== "function") {
      setRoute(nextRoute);
      return;
    }
    try {
      document.startViewTransition(() => flushSync(() => setRoute(nextRoute)));
    } catch {
      setRoute(nextRoute);
    }
  }, []);

  const navigateToRoute = useCallback((nextRoute) => {
    const nextHash = `#${nextRoute}`;
    if (window.location.hash !== nextHash) {
      window.history.pushState({}, "", nextHash);
    }
    commitRouteChange(nextRoute);
    if (route === nextRoute) window.scrollTo({ top: 0, behavior: "smooth" });
  }, [commitRouteChange, route]);

  const hasSavedSubjectSelection = Boolean(
    (currentUserWithSubjectSelection.selectedSubjectCodes ?? []).length > 0,
  );
  const canLoadMaterialData = !convexEnabled || canSeeAllMaterials || hasSavedSubjectSelection;

  useEffect(() => {
    if (!convexEnabled) return undefined;
    configureMaterialFileActions({
      createUpload: createMaterialUpload,
      createDownload: createMaterialDownload,
      remove: removeMaterialStorage,
    });
    return () => configureMaterialFileActions(null);
  }, [convexEnabled, createMaterialDownload, createMaterialUpload, removeMaterialStorage]);

  useEffect(() => {
    const syncRouteFromLocation = () => {
      const nextRoute = window.location.hash.replace("#", "") || "landing";
      commitRouteChange(nextRoute);
    };
    window.addEventListener("hashchange", syncRouteFromLocation);
    window.addEventListener("popstate", syncRouteFromLocation);
    return () => {
      window.removeEventListener("hashchange", syncRouteFromLocation);
      window.removeEventListener("popstate", syncRouteFromLocation);
    };
  }, [commitRouteChange]);

  useEffect(() => {
    saveJson(STORAGE_KEY, appState);
  }, [appState]);

  useEffect(() => {
    setToolLimit(6);
  }, [toolSearch, toolSubject, toolSort]);

  function showToast(message) {
    setToast(message);
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => setToast(""), 2600);
  }

  useEffect(() => {
    if (!convexEnabled || !subjectSelection?.shouldShowModal) return;
    setSubjectSelectionOpen(true);
  }, [convexEnabled, subjectSelection?.shouldShowModal]);

  async function updateSubjectSelection(subjectCodes) {
    const updatedProfile = await saveSubjectSelection({ email: currentUser.email, subjectCodes });
    const nextUser = {
      ...currentUser,
      selectedSubjectCodes: updatedProfile?.selectedSubjectCodes ?? subjectCodes,
      subjectSelectionModalSeen: updatedProfile?.subjectSelectionModalSeen ?? updatedProfile?.modalSeen ?? true,
      subjectSelectionEditsRemaining: updatedProfile?.subjectSelectionEditsRemaining ?? updatedProfile?.editsRemaining,
      subjectSelectionPeriodStart: updatedProfile?.subjectSelectionPeriodStart ?? updatedProfile?.periodStart,
      subjectSelectionPeriodEnd: updatedProfile?.subjectSelectionPeriodEnd ?? updatedProfile?.periodEnd,
      subjectSelectionUpdatedAt: updatedProfile?.subjectSelectionUpdatedAt ?? updatedProfile?.updatedAt,
    };
    onUserUpdate(nextUser);
    setSubjectSelectionOpen(false);
    showToast("Materias del trimestre actualizadas.");
  }

  function addMaterial(material) {
    const newMaterial = {
      ...material,
      id: `mat-${Date.now()}`,
      saved: false,
      updated: new Date().toISOString().slice(0, 10),
    };
    setAppState((current) => ({
      ...current,
      materials: [newMaterial, ...(current.materials ?? [])],
    }));
    showToast("Recurso guardado localmente.");
  }

  function toggleMaterialSaved(material) {
    setAppState((current) => ({
      ...current,
      materials: (current.materials ?? []).map((item) => (item.id === material.id ? { ...item, saved: !item.saved } : item)),
    }));
  }

  function updateFlowStatus(code, status) {
    setAppState((current) => ({
      ...current,
      flowStatuses: { ...current.flowStatuses, [code]: status },
    }));
  }

  function updateFlowStatuses(changes) {
    setAppState((current) => ({
      ...current,
      flowStatuses: {
        ...current.flowStatuses,
        ...Object.fromEntries(changes.map(({ courseCode, status }) => [courseCode, status])),
      },
    }));
  }

  const loadMoreTools = useCallback(() => {
    setToolLimit((current) => current + 6);
  }, []);

  const allowedRoutes = [
    "landing",
    "career",
    "quarter",
    "materials",
    "tools",
    "professors",
    "profile",
    ...(isAdminForMaterialAccess ? ["users", "payments"] : ["plans"]),
  ];
  const currentRoute = allowedRoutes.includes(route) ? route : (isAdminForMaterialAccess ? "users" : "landing");
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [currentRoute]);

  const materials = filterMaterials(appState.materials ?? [], materialSearch, materialFormat, materialLevel, materialSubject);
  const visibleLocalMaterials = materialSavedOnly ? materials.filter((material) => material.saved) : materials;

  return (
    <>
      <canvas id="study-canvas" aria-hidden="true" />
      {convexEnabled && <ConvexUserProfileSync currentUser={currentUserWithSubjectSelection} onUserUpdate={onUserUpdate} />}
      {isBlockedUser ? (
        <BlockedAccountScreen onSignOut={onSignOut} />
      ) : (
      <>
      <AppShell
        currentRoute={currentRoute}
        onNavigate={navigateToRoute}
        theme={theme}
        onThemeChange={onThemeChange}
        isAdmin={isAdminForMaterialAccess}
        pendingPaymentCount={pendingAdminPaymentCount ?? 0}
        showSybitsBalance={showSybitsBalance}
        sybitsBalance={isLibre || isCollaborator ? "Ilimitados" : entitlements?.sybitsBalance ?? currentUserWithSubjectSelection.sybitsBalance}
      />
      <main id="view-root" className="view-root is-mounted" tabIndex="-1">
        {currentRoute === "landing" && (
          <LandingView
            currentUser={currentUserWithSubjectSelection}
            sybitsBalance={isLibre || isCollaborator ? "Ilimitados" : entitlements?.sybitsBalance ?? currentUserWithSubjectSelection.sybitsBalance}
            subjectUseBalance={isLibre || isCollaborator ? "Ilimitados" : entitlements?.subjectUseBalance ?? currentUserWithSubjectSelection.subjectUseBalance}
            selectedSubjectCount={currentUserWithSubjectSelection.selectedSubjectCodes.length}
            isCollaborator={isCollaborator}
            isLibre={isLibre}
            isAdmin={isAdminForMaterialAccess}
          />
        )}
        {currentRoute === "career" && (
          convexEnabled ? (
            <ConvexFlowSection
              currentUser={currentUserWithSubjectSelection}
              canLoadMaterials={canLoadMaterialData}
              canSeeAllCareerSubjects={canSeeAllCareerSubjects}
              onOpenMaterialInLibrary={(material, course) => {
                setMaterialSearch(material.title);
                setMaterialSubject(course?.code ?? materialSubjectIds(material)[0] ?? "Todas");
                window.location.hash = "materials";
              }}
            />
          ) : (
            <FlowView flowPeriods={flowPeriods} flowStatuses={appState.flowStatuses} onStatusChange={updateFlowStatus} onPeriodStatusChange={updateFlowStatuses} />
          )
        )}
        {currentRoute === "quarter" && <QuarterView currentUser={currentUserWithSubjectSelection} entitlements={entitlements} />}
        {currentRoute === "materials" && (
          convexEnabled ? (
            <ConvexMaterialsSection
              currentUser={currentUserWithSubjectSelection}
              entitlements={entitlements}
              canLoadMaterials={canLoadMaterialData}
              canSeeAllCareerSubjects={canSeeAllMaterials}
              search={materialSearch}
              format={materialFormat}
              level={materialLevel}
              subject={materialSubject}
              sort={materialSort}
              savedOnly={materialSavedOnly}
              onSearchChange={setMaterialSearch}
              onFormatChange={setMaterialFormat}
              onLevelChange={setMaterialLevel}
              onSubjectChange={setMaterialSubject}
              onSortChange={setMaterialSort}
              onSavedOnlyChange={setMaterialSavedOnly}
            />
          ) : (
            <MaterialsView
              materials={visibleLocalMaterials}
              subjects={subjects}
              isAdminUser={isAdminForMaterialAccess}
              remoteStatus="Biblioteca disponible sin conexion"
              search={materialSearch}
              format={materialFormat}
              level={materialLevel}
              subject={materialSubject}
              sort={materialSort}
              savedOnly={materialSavedOnly}
              onSearchChange={setMaterialSearch}
              onFormatChange={setMaterialFormat}
              onLevelChange={setMaterialLevel}
              onSubjectChange={setMaterialSubject}
              onSortChange={setMaterialSort}
              onSavedOnlyChange={setMaterialSavedOnly}
              onAddMaterial={null}
              onToggleSaved={null}
              countMaterials={appState.materials ?? []}
            />
          )
        )}
        {currentRoute === "tools" && (
          <ToolsView
            subjects={buildToolSubjectsForUser(
              currentUserWithSubjectSelection,
              canSeeAllCareerSubjects,
            )}
            currentPlan={currentUserWithSubjectSelection.plan}
            entitlements={entitlements}
            toolsLocked={false}
            userEmail={currentUser.email}
            search={toolSearch}
            subject={toolSubject}
            sort={toolSort}
            limit={toolLimit}
            onSearchChange={setToolSearch}
            onSubjectChange={setToolSubject}
            onSortChange={setToolSort}
            onLoadMore={loadMoreTools}
          />
        )}
        {currentRoute === "plans" && (
          <PlansView
            currentUser={currentUserWithSubjectSelection}
            currentPlan={currentUserWithSubjectSelection.plan}
            isAdmin={isAdminForMaterialAccess}
            pendingPayment={pendingPayment}
          />
        )}
        {currentRoute === "users" && convexEnabled && isAdminForMaterialAccess && (
          <UsersView adminEmail={currentUser.email} />
        )}
        {currentRoute === "payments" && convexEnabled && isAdminForMaterialAccess && (
          <PaymentsView adminEmail={currentUser.email} />
        )}
        {currentRoute === "professors" && (convexEnabled
          ? <ProfessorsView currentUser={currentUser} isAdmin={isAdminForMaterialAccess} />
          : <section className="workspace"><div className="material-empty-state"><h2>Profesores no disponibles</h2><p>Conecta la base de datos para consultar profesores y enviar encuestas.</p></div></section>)}
        {currentRoute === "profile" && (
          convexEnabled ? (
            <ConvexProfileSection
              currentUser={currentUser}
              subjectSelection={subjectSelection}
              pendingPayment={pendingPayment}
              onOpenSubjectSelection={() => setSubjectSelectionOpen(true)}
              onUserUpdate={onUserUpdate}
              onSignOut={onSignOut}
            />
          ) : (
            <ProfileView
              currentUser={currentUser}
              profile={currentUser}
              onSave={async (profile) => {
                const nextUser = { ...currentUser, ...profile };
                onUserUpdate(nextUser);
              }}
              onSignOut={onSignOut}
            />
          )
        )}
      </main>
      <LegalLinks className="app-legal-links" />
      <div id="toast" className={`toast ${toast ? "is-visible" : ""}`} role="status" aria-live="polite">
        {toast}
      </div>
      {convexEnabled && subjectSelectionOpen && subjectSelection && (
        <SubjectSelectionModal
          selectionState={subjectSelection}
          onGoToProfile={() => {
            setSubjectSelectionOpen(false);
            window.location.hash = "profile";
          }}
          onCancel={() => {
            setSubjectSelectionOpen(false);
          }}
          onSave={updateSubjectSelection}
        />
      )}
      </>
      )}
    </>
  );
}

function BlockedAccountScreen({ onSignOut }) {
  return (
    <main className="blocked-account-screen">
      <section className="blocked-account-card">
        <p className="eyebrow">Cuenta bloqueada</p>
        <h1>Tu acceso a Synapse fue bloqueado</h1>
        <p>
          Esta cuenta fue bloqueada por romper reglas de uso o no cumplir con un comportamiento adecuado dentro de la app.
        </p>
        <button className="primary-action danger-primary" type="button" onClick={onSignOut}>
          Cerrar sesión
        </button>
      </section>
    </main>
  );
}

function SubjectSelectionModal({ selectionState, onCancel, onGoToProfile, onSave }) {
  const [query, setQuery] = useState("");
  const [selectedCodes, setSelectedCodes] = useState(() => selectionState.selectedSubjectCodes ?? []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmEditOpen, setConfirmEditOpen] = useState(false);
  useEffect(() => {
    document.documentElement.classList.add("subject-selection-modal-open");
    document.body.classList.add("subject-selection-modal-open");
    return () => {
      document.documentElement.classList.remove("subject-selection-modal-open");
      document.body.classList.remove("subject-selection-modal-open");
    };
  }, []);

  const limit = selectionState.limit ?? 8;
  const subjectUseBalance = Math.max(0, selectionState.subjectUseBalance ?? 0);
  const isLibre = selectionState.isLibre || selectionState.userType === "libre";
  const availableSubjects = selectionState.availableSubjects ?? [];
  const selectedSet = new Set(selectedCodes);
  const visibleSubjects = availableSubjects.filter((subject) => {
    return matchesFuzzySearch(query, [
      subject.code,
      subject.name,
      subject.careers?.map((career) => career.name).join(" "),
    ]);
  });
  const selectedSubjects = selectedCodes
    .map((code) => availableSubjects.find((subject) => subject.code === code))
    .filter(Boolean);
  const isRequiredFirstSelection = (selectionState.selectedSubjectCodes ?? []).length === 0;
  const canEdit = isRequiredFirstSelection || !selectionState.modalSeen || (selectionState.editsRemaining ?? 0) > 0;
  const selectionChanged = !sameStringSetLocal(selectedCodes, selectionState.selectedSubjectCodes ?? []);
  const periodEndLabel = selectionState.periodEnd
    ? new Date(selectionState.periodEnd).toLocaleDateString("es-VE", { day: "2-digit", month: "short", year: "numeric" })
    : "durante los proximos 3 meses";
  const resetLabel = selectionState.periodEnd
    ? formatSubjectSelectionResetDate(selectionState.periodEnd)
    : "Se activa al guardar";

  useEffect(() => {
    setSelectedCodes(selectionState.selectedSubjectCodes ?? []);
  }, [selectionState.selectedSubjectCodes]);

  function toggleSubject(code) {
    setError("");
    setSelectedCodes((currentCodes) => {
      if (currentCodes.includes(code)) return currentCodes.filter((item) => item !== code);
      if (currentCodes.length >= limit) {
        setError(`Solo puedes escoger ${limit} materias por trimestre.`);
        return currentCodes;
      }
      return [...currentCodes, code];
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy || confirmEditOpen) return;
    setError("");
    if (!canEdit) {
      setError("Ya usaste tus 2 ediciones de materias para este trimestre.");
      return;
    }
    if (selectedCodes.length === 0) {
      setError("Selecciona al menos una materia para continuar.");
      return;
    }
    if (selectionChanged) {
      setConfirmEditOpen(true);
      return;
    }
    await saveSelection();
  }

  async function saveSelection() {
    try {
      setBusy(true);
      await onSave(selectedCodes);
    } catch (saveError) {
      setError(saveError?.message ?? "No se pudo guardar la selección.");
    } finally {
      setBusy(false);
      setConfirmEditOpen(false);
    }
  }

  return createPortal(
    <>
      <div className="course-detail-overlay is-visible subject-selection-overlay" role="dialog" aria-modal={!confirmEditOpen} inert={confirmEditOpen ? "" : undefined}>
        <section className="course-detail-modal subject-selection-modal">
          <header>
            <div>
              <h2>Materias del trimestre</h2>
              <span>{selectedCodes.length}/{limit} seleccionadas · {isLibre ? "usos de seguimiento ilimitados" : `${subjectUseBalance} usos de seguimiento disponibles`}</span>
            </div>
          </header>
          <form className="subject-selection-body" onSubmit={handleSubmit}>
            <p>
              Escoge hasta {limit} materias de tus carreras. Esta selección no consume usos: cada uso se descuenta al activar el seguimiento de evaluaciones en Trimestre. Los usos sin gastar se conservan para próximos trimestres. Solo verás materiales y herramientas de estas materias hasta {periodEndLabel}.
            </p>
            {availableSubjects.length === 0 ? (
              <div className="subject-selection-empty">
                <strong>No hay carreras seleccionadas</strong>
                <span>Actualiza tu perfil para elegir tu carrera y poder escoger materias.</span>
                <button className="quiet-button" type="button" onClick={onGoToProfile} disabled={busy}>
                  Completar perfil
                </button>
              </div>
            ) : (
              <>
                <label className="subject-selection-search">
                  Buscar materia
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Nombre o código..."
                  />
                </label>
                <div className="subject-selection-picked" aria-label="Materias seleccionadas">
                  {selectedSubjects.length === 0 ? (
                    <span>Ninguna materia seleccionada todavía.</span>
                  ) : selectedSubjects.map((subject) => (
                    <button key={subject.code} type="button" onClick={() => toggleSubject(subject.code)}>
                      {subject.name} <small>{subject.code}</small>
                    </button>
                  ))}
                </div>
                <div className="subject-selection-list">
                  {visibleSubjects.map((subject) => {
                    const selected = selectedSet.has(subject.code);
                    return (
                      <button
                        key={subject.code}
                        className={selected ? "subject-selection-option is-selected" : "subject-selection-option"}
                        type="button"
                        onClick={() => toggleSubject(subject.code)}
                      >
                        <span>
                          <strong>{subject.name}</strong>
                          <small>{formatSubjectOptionMeta(subject)}</small>
                        </span>
                        <b>{selected ? "Seleccionada" : "Agregar"}</b>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            {error && <p className="auth-error">{error}</p>}
            <div className="profile-actions subject-selection-actions">
              <div className="subject-selection-reset-note">
                <strong>Reinicio: {resetLabel}</strong>
                <span>El límite de 8 se reinicia cada trimestre; tus usos sin gastar se conservan.</span>
              </div>
              {!isRequiredFirstSelection && (
                <button className="quiet-button" type="button" onClick={onCancel} disabled={busy}>
                  Cancelar
                </button>
              )}
              <button className="primary-action" type="submit" disabled={busy || availableSubjects.length === 0 || !canEdit}>
                {busy ? "Guardando..." : "Guardar materias"}
              </button>
            </div>
          </form>
        </section>
      </div>
      {confirmEditOpen && (
        <SubjectSelectionEditConfirmModal
          editsRemaining={selectionState.editsRemaining ?? 0}
          consumesEdit={!isRequiredFirstSelection && selectionState.plan === "free" && selectionState.userType !== "admin"}
          busy={busy}
          onCancel={() => setConfirmEditOpen(false)}
          onConfirm={saveSelection}
        />
      )}
    </>,
    document.body,
  );
}

function formatSubjectSelectionResetDate(timestamp) {
  return new Date(timestamp).toLocaleDateString("es-VE", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function SubjectSelectionEditConfirmModal({ editsRemaining, consumesEdit, busy, onCancel, onConfirm }) {
  const nextEdits = Math.max(0, editsRemaining - 1);
  return (
    <div className="course-detail-overlay is-visible subject-edit-confirm-overlay" role="dialog" aria-modal="true" aria-label="Confirmar selección de materias" style={{ zIndex: 130 }}>
      <section className="course-detail-modal subject-edit-confirm-modal">
        <header>
          <div>
            <h2>{consumesEdit ? "Usar una edición" : "Confirmar materias"}</h2>
            <span>Confirmación requerida</span>
          </div>
        </header>
        <div className="course-detail-body">
          <p>
            {consumesEdit
              ? `Guardar estos cambios gastará una edición de tus materias del trimestre. Te quedarán ${nextEdits} ${nextEdits === 1 ? "edición disponible" : "ediciones disponibles"}.`
              : "¿Confirmas que deseas guardar esta selección de materias? Este cambio no consume una edición."}
          </p>
          <div className="profile-actions">
            <button className="quiet-button" type="button" onClick={onCancel} disabled={busy} autoFocus>Cancelar</button>
            <button className="primary-action" type="button" onClick={onConfirm} disabled={busy}>
              {busy ? "Guardando..." : "Sí, guardar cambios"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

function ConvexProfileSection({ currentUser, subjectSelection, pendingPayment, onOpenSubjectSelection, onUserUpdate, onSignOut }) {
  const profile = useQuery(api.users.getProfile, { email: currentUser.email });
  const updateProfile = useMutation(api.users.updateMyProfile);

  async function saveProfile(profilePatch) {
    const nextUser = { ...currentUser, ...profilePatch };
    const savedProfile = await updateProfile({
      ...toProfileArgs(nextUser),
      expectedUpdatedAt: profile?.updatedAt ?? 0,
    });
    const resolvedUser = {
      ...nextUser,
      careerSelectionPeriodStart: savedProfile?.careerSelectionPeriodStart,
      careerSelectionPeriodEnd: savedProfile?.careerSelectionPeriodEnd,
      careerSelectionEditsRemaining: savedProfile?.careerSelectionEditsRemaining,
      careerSelectionUpdatedAt: savedProfile?.careerSelectionUpdatedAt,
    };
    onUserUpdate(resolvedUser);
  }

  return (
    <ProfileView
      currentUser={currentUser}
      profile={profile}
      subjectSelection={subjectSelection}
      pendingPayment={pendingPayment}
      onOpenSubjectSelection={profile?.userType === "admin" ? () => { window.location.hash = "quarter"; } : onOpenSubjectSelection}
      subjectSelectionActionLabel={profile?.userType === "admin" ? "Abrir trimestre" : undefined}
      onSave={saveProfile}
      onSignOut={onSignOut}
    />
  );
}

function ConvexMaterialsSection({ currentUser, entitlements, canLoadMaterials = true, canSeeAllCareerSubjects = false, search, format, level, subject, sort, savedOnly, onSearchChange, onFormatChange, onLevelChange, onSubjectChange, onSortChange, onSavedOnlyChange }) {
  const convexClient = useConvex();
  const args = useMemo(() => ({ userEmail: currentUser.email, search, format, level, subject, sort, savedOnly }), [currentUser.email, search, format, level, subject, sort, savedOnly]);
  const filterKey = useMemo(() => JSON.stringify({ userEmail: currentUser.email, search, format, level, subject, sort, savedOnly, canLoadMaterials }), [currentUser.email, search, format, level, subject, sort, savedOnly, canLoadMaterials]);
  const displayLimitKey = `synapse-material-display-limit-v1:${filterKey}`;
  const libraryState = useQuery(api.documents.libraryRevision, canLoadMaterials ? {} : "skip");
  const libraryRevision = libraryState?.revision ?? 0;
  const catalogScopeKey = useMemo(() => [
    currentUser.email,
    (currentUser.careers ?? []).filter(Boolean).sort().join(","),
    canSeeAllCareerSubjects ? "__all__" : (currentUser.selectedSubjectCodes ?? []).filter(Boolean).sort().join(","),
  ].join("::"), [canSeeAllCareerSubjects, currentUser.careers, currentUser.email, currentUser.selectedSubjectCodes]);
  const materialCatalog = useMaterialCatalog({ userEmail: currentUser.email, scopeKey: catalogScopeKey, serverRevision: libraryRevision, enabled: canLoadMaterials });
  const facetArgs = useMemo(() => ({ userEmail: currentUser.email, search, format, level, subject, savedOnly }), [currentUser.email, search, format, level, subject, savedOnly]);
  const access = useQuery(api.users.getAccess, { email: currentUser.email });
  const courseCatalogArgs = useMemo(() => ({ userEmail: currentUser.email }), [currentUser.email]);
  const courseCatalogRevision = useQuery(api.flows.getCourseCatalogRevision, canLoadMaterials ? {} : "skip");
  const { data: courseCatalog = [] } = useCachedConvexQuery(api.flows.listCourses, courseCatalogArgs, "flows.listCourses", {
    initialValue: [],
    enabled: canLoadMaterials,
    waitForCacheVersion: true,
    cacheVersion: courseCatalogRevision === undefined ? undefined : `${FLOW_CATALOG_VERSION}:all-careers-admin-v3:${catalogScopeKey}:${courseCatalogRevision}`,
    ttlMs: 1000 * 60 * 60 * 24 * 30,
    preferCacheMs: 1000 * 60 * 60 * 6,
  });
  const createDocument = useMutation(api.documents.create);
  const updateDocument = useMutation(api.documents.update);
  const deleteDocument = useMutation(api.documents.remove);
  const toggleSaved = useMutation(api.documents.toggleSaved);
  const rateDocument = useMutation(api.documents.rate);
  const removeDocumentRating = useMutation(api.documents.removeRating);
  const incrementView = useMutation(api.documents.incrementView);
  const consumeMaterialAccess = useMutation(api.users.consumeMaterialAccess);
  const rebuildLibraryStats = useMutation(api.documents.rebuildLibraryStats);
  const [localRows, setLocalRows] = useState([]);
  const [hiddenRowIds, setHiddenRowIds] = useState(() => new Set());
  const [displayLimit, setDisplayLimit] = useState(() => Math.max(6, Number(loadJson(displayLimitKey, 6)) || 6));

  useEffect(() => {
    setLocalRows([]);
    setHiddenRowIds(new Set());
    setDisplayLimit(6);
  }, [filterKey]);

  useEffect(() => {
    try {
      saveJson(displayLimitKey, displayLimit);
    } catch (error) {
      console.warn("No se pudo guardar el avance de la lista local de materiales.", error);
    }
  }, [displayLimit, displayLimitKey]);

  useEffect(() => {
    const remoteIds = new Set((materialCatalog.results ?? []).map((row) => row._id));
    setLocalRows((currentRows) => currentRows.filter((row) => !remoteIds.has(row._id)));
  }, [materialCatalog.results]);

  const isAdminUser = access?.userType === "admin" || (access === undefined && ADMIN_EMAIL_FALLBACKS.includes(currentUser.email.toLowerCase()));
  const catalogRows = canLoadMaterials ? mergeMaterialRows(materialCatalog.results ?? [], localRows, hiddenRowIds) : [];
  const allowedSubjectCodes = useMemo(
    () => getSelectedSubjectCodeSet(currentUser, isAdminUser || canSeeAllCareerSubjects),
    [canSeeAllCareerSubjects, currentUser.selectedSubjectCodes, currentUser.userType, isAdminUser],
  );
  const scopedCatalogRows = allowedSubjectCodes
    ? catalogRows.filter((row) => materialSubjectIds(row).some((subjectId) => allowedSubjectCodes.has(subjectId)))
    : catalogRows;
  const allMaterialRows = sortMaterialRows(scopedCatalogRows.filter((row) => materialMatchesListFilters(row, args)), args.sort);
  const materialRows = allMaterialRows.slice(0, displayLimit);
  const materials = materialRows.map(fromConvexDocument);
  const rawMaterialSubjects = courseCatalog ?? [];
  const materialSubjects = useMemo(
    () => filterSubjectsForUserCareers(rawMaterialSubjects, currentUser, isAdminUser || canSeeAllCareerSubjects),
    [canSeeAllCareerSubjects, rawMaterialSubjects, currentUser, isAdminUser],
  );
  const displayedFacets = useMemo(() => buildFacetStatsFromRows(scopedCatalogRows, facetArgs), [scopedCatalogRows, facetArgs]);
  const filteredTotal = displayedFacets?.filteredTotal ?? 0;
  const hasMoreMaterials = displayLimit < allMaterialRows.length;
  const isLoadingFirstPage = canLoadMaterials && materialCatalog.status === "LoadingFirstPage" && allMaterialRows.length === 0;
  const isLoadingMore = false;
  const canAddMaterials =
    access?.canAddMaterials === true || isAdminUser || access?.userType === "collaborator";
  const canManageMaterials = access?.canManageMaterials === true || isAdminUser;
  const canAddProtectedMaterials = access?.canAddProtectedMaterials === true || isAdminUser;

  useEffect(() => {
    if (!canLoadMaterials || !libraryState || (libraryState.statsReady && libraryState.searchIndexReady) || !canManageMaterials) return;
    rebuildLibraryStats({ userEmail: currentUser.email }).catch((error) => {
      console.warn("No se pudieron inicializar los índices de biblioteca.", error);
    });
  }, [canManageMaterials, canLoadMaterials, currentUser.email, libraryState, rebuildLibraryStats]);

  useEffect(() => {
    if (subject === "Todas" || materialSubjects.length === 0) return;
    if (!materialSubjects.some((item) => item.id === subject)) onSubjectChange("Todas");
  }, [materialSubjects, onSubjectChange, subject]);

  async function addMaterial(material) {
    if (!canAddMaterials) throw new Error("No tienes permiso para agregar materiales.");
    if (!canAddProtectedMaterials && material.sourceType === "pdf") {
      throw new Error("Los colaboradores solo pueden agregar materiales mediante links externos.");
    }
    const image = canAddProtectedMaterials
      ? await uploadMaterialImage(material.imageFile, currentUser.email)
      : null;
    const now = Date.now();

    if (material.sourceType === "drive" || material.sourceType === "youtube") {
      const isYoutube = material.sourceType === "youtube";
      const document = {
        title: material.title,
        subject: material.subjects?.[0] ?? material.subject,
        subjects: material.subjects ?? [material.subject].filter(Boolean),
        format: isYoutube ? "Video" : material.format,
        level: material.level,
        source: isYoutube ? "YouTube" : "Link externo",
        externalUrl: material.externalUrl,
        imageStorageBucket: image?.bucket,
        imageStoragePath: image?.path,
        imageFileName: image?.fileName,
        userEmail: currentUser.email,
        metadata: isYoutube ? { kind: "youtube-video", provider: "youtube" } : { kind: "drive-link", provider: "drive" },
      };
      const id = await createDocument(document);
      const row = toOptimisticDocumentRow(id, document, now, currentUser.email);
      insertMaterialEverywhere(row);
      adjustDisplayedFacets(row, 1);
      return;
    }

    const storage = await uploadMaterialPdf(material.file, currentUser.email);
    const document = {
      title: material.title,
      subject: material.subjects?.[0] ?? material.subject,
      subjects: material.subjects ?? [material.subject].filter(Boolean),
      format: material.format || "PDF",
      level: material.level,
      source: storage.fileName,
      storageBucket: storage.bucket,
      storagePath: storage.path,
      imageStorageBucket: image?.bucket,
      imageStoragePath: image?.path,
      imageFileName: image?.fileName,
      fileName: storage.fileName,
      mimeType: storage.mimeType,
      fileSize: storage.size,
      userEmail: currentUser.email,
      metadata: { storage: "supabase", kind: "pdf" },
    };
    const id = await createDocument(document);
    const row = toOptimisticDocumentRow(id, document, now, currentUser.email);
    insertMaterialEverywhere(row);
    adjustDisplayedFacets(row, 1);
  }

  async function toggleMaterialSaved(material) {
    updateMaterialEverywhere(material._id, (item) => ({ ...item, saved: !item.saved }));
    try {
      await toggleSaved({ id: material._id, userEmail: currentUser.email });
    } catch (error) {
      updateMaterialEverywhere(material._id, (item) => ({ ...item, saved: !item.saved }));
      throw error;
    }
  }

  async function rateMaterial(material, rating) {
    updateMaterialEverywhere(material._id, (item) => optimisticRatingPatch(item, rating));
    rateDocument({ id: material._id, userEmail: currentUser.email, rating }).catch((error) => {
      console.warn("No se pudo guardar la calificación.", error);
    });
  }

  async function clearMaterialRating(material) {
    updateMaterialEverywhere(material._id, optimisticRemoveRatingPatch);
    removeDocumentRating({ id: material._id, userEmail: currentUser.email }).catch((error) => {
      console.warn("No se pudo quitar la calificación.", error);
    });
  }

  async function registerMaterialView(material) {
    updateMaterialEverywhere(material._id, (item) => ({ ...item, viewCount: (item.viewCount ?? 0) + 1 }));
    incrementView({ id: material._id }).then((result) => {
      if (Number.isFinite(result?.viewCount)) {
        updateMaterialEverywhere(material._id, (item) => ({ ...item, viewCount: result.viewCount }));
      }
    }).catch((error) => {
      updateMaterialEverywhere(material._id, (item) => ({ ...item, viewCount: Math.max(0, (item.viewCount ?? 1) - 1) }));
      console.warn("No se pudo registrar la vista.", error);
    });
  }

  async function requestMaterialAccess(material) {
    const isAdmin = entitlements?.isAdmin || currentUser.userType === "admin";
    const isCollaborator = entitlements?.isCollaborator || entitlements?.userType === "collaborator" || currentUser.userType === "collaborator";
    const isLibre = entitlements?.isLibre || entitlements?.userType === "libre" || currentUser.userType === "libre";
    const isProMaterial = String(material.level ?? "").toLowerCase() === "pro";
    if (isAdmin || isCollaborator || !isProMaterial) return { allowed: true };

    const liveAccess = await convexClient.query(api.users.previewMaterialAccess, {
      email: currentUser.email,
      documentId: material._id,
    });
    if (!liveAccess.allowed) {
      return {
        allowed: false,
        title: "Saldo de Sybits insuficiente",
        message: liveAccess.reason ?? "No tienes Sybits suficientes para abrir este material Pro.",
        showPlansAction: true,
      };
    }

    if (!liveAccess.requiresConfirmation) return { allowed: true };

    return {
      allowed: false,
      needsConfirmation: true,
      title: "Desbloquear material Pro",
      message: `${liveAccess.message}${isLibre ? "" : ` Te quedarán ${liveAccess.balanceAfterUse} Sybits.`} El material permanecerá desbloqueado hasta el próximo reinicio del trimestre.`,
      confirmLabel: isLibre ? "Desbloquear material" : `Pagar ${liveAccess.cost} Sybits`,
      onConfirm: async () => {
        await consumeMaterialAccess({ email: currentUser.email, documentId: material._id });
      },
    };
  }

  function getMaterialAccessBadge(material) {
    const isAdmin = entitlements?.isAdmin || currentUser.userType === "admin";
    const isCollaborator = entitlements?.isCollaborator || entitlements?.userType === "collaborator" || currentUser.userType === "collaborator";
    const isLibre = entitlements?.isLibre || entitlements?.userType === "libre" || currentUser.userType === "libre";
    const isProMaterial = String(material.level ?? "").toLowerCase() === "pro";
    if (!isProMaterial) {
      return {
        icon: "✓",
        label: "Libre",
        title: "Material gratis disponible para tu cuenta.",
        className: "has-access-free",
      };
    }
    if (isAdmin || isCollaborator || isLibre) {
      return {
        icon: "✓",
        label: isAdmin ? "Desbloqueado" : isCollaborator ? "Incluido" : "Sybits ilimitados",
        title: isAdmin ? "Material Pro disponible para el administrador." : isCollaborator ? "Material Pro incluido para colaboradores." : "Puedes desbloquear este material con tus Sybits ilimitados.",
        className: "has-access-unlocked",
      };
    }
    const usedIds = entitlements?.proMaterials?.usedIds ?? [];
    const balance = entitlements?.sybitsBalance ?? currentUser.sybitsBalance ?? 0;
    if (usedIds.includes(String(material._id))) {
      return {
        icon: "✓",
        label: "Desbloqueado",
        title: "Ya pagaste este material con Sybits. Seguirá desbloqueado hasta el próximo reinicio del trimestre.",
        className: "has-access-unlocked",
      };
    }
    if (balance >= 15) {
      return {
        icon: "↯",
        label: "15 Sybits",
        title: "Desbloquea este material Pro por 15 Sybits. Quedará disponible hasta el próximo reinicio del trimestre.",
        className: "has-access-quota",
      };
    }
    return {
      icon: "⌁",
      label: "15 Sybits",
      title: `Necesitas 15 Sybits para desbloquear este material. Tu saldo es ${balance}.`,
      className: "has-access-locked",
    };
  }

  function updateMaterialEverywhere(materialId, updater) {
    const existingRow = findMaterialRow(materialId, localRows, materialCatalog.results ?? []);
    if (existingRow) {
      const updatedRow = updater(existingRow);
      setLocalRows((currentRows) => upsertLocalMaterialRow(currentRows, updatedRow, args));
    }
    materialCatalog.updateRow(materialId, updater);
  }

  function removeMaterialEverywhere(materialId) {
    setHiddenRowIds((currentIds) => new Set([...currentIds, materialId]));
    setLocalRows((currentRows) => removeMaterialRows(currentRows, materialId));
    materialCatalog.removeRow(materialId);
  }

  function insertMaterialEverywhere(row) {
    if (materialMatchesListFilters(row, args)) {
      setHiddenRowIds((currentIds) => {
        const nextIds = new Set(currentIds);
        nextIds.delete(row._id);
        return nextIds;
      });
      setLocalRows((currentRows) => upsertLocalMaterialRow(currentRows, row, args));
    }
    materialCatalog.upsertRow(row);
  }

  function loadMoreMaterialsPage() {
    if (displayLimit < allMaterialRows.length) {
      setDisplayLimit((currentLimit) => currentLimit + 6);
      return;
    }
  }

  async function editMaterial(updatedMaterial) {
    if (!canManageMaterials) throw new Error("Solo administradores pueden editar materiales.");
    
    const originalMaterial = findMaterialRow(updatedMaterial._id, localRows, materialCatalog.results ?? []) || updatedMaterial;
    let replacedStoragePath = null;
    let replacedImageStoragePath = null;
    
    let nextImageFields = {};
    if (updatedMaterial.imageFile && updatedMaterial.imageFile.size > 0) {
      const image = await uploadMaterialImage(updatedMaterial.imageFile, currentUser.email);
      if (image) {
        replacedImageStoragePath = updatedMaterial.imageStoragePath ?? null;
        nextImageFields = {
          imageStorageBucket: image.bucket,
          imageStoragePath: image.path,
          imageFileName: image.fileName,
        };
      }
    }

    const updatePayload = {
      id: updatedMaterial._id,
      title: updatedMaterial.title,
      subject: updatedMaterial.subjects?.[0] ?? updatedMaterial.subject,
      subjects: updatedMaterial.subjects ?? [updatedMaterial.subject].filter(Boolean),
      format: updatedMaterial.format,
      level: updatedMaterial.level,
      userEmail: currentUser.email,
      ...nextImageFields,
    };

    if (updatedMaterial.sourceType === "drive" || updatedMaterial.sourceType === "youtube") {
      const isYoutube = updatedMaterial.sourceType === "youtube";
      updatePayload.format = isYoutube ? "Video" : updatedMaterial.format;
      updatePayload.source = isYoutube ? "YouTube" : "Link externo";
      updatePayload.externalUrl = updatedMaterial.externalUrl;
      updatePayload.clearStorageFile = true;
      updatePayload.metadata = isYoutube ? { kind: "youtube-video", provider: "youtube" } : { kind: "drive-link", provider: "drive" };
      replacedStoragePath = updatedMaterial.storagePath ?? null;
    }

    if (updatedMaterial.sourceType === "pdf") {
      if (updatedMaterial.file && updatedMaterial.file.size > 0) {
        const storage = await uploadMaterialPdf(updatedMaterial.file, currentUser.email);
        replacedStoragePath = updatedMaterial.storagePath ?? null;
        updatePayload.source = storage.fileName;
        updatePayload.storageBucket = storage.bucket;
        updatePayload.storagePath = storage.path;
        updatePayload.fileName = storage.fileName;
        updatePayload.mimeType = storage.mimeType;
        updatePayload.fileSize = storage.size;
        updatePayload.clearExternalUrl = true;
        updatePayload.metadata = { storage: "supabase", kind: "pdf" };
      } else {
        updatePayload.clearExternalUrl = !updatedMaterial.externalUrl;
      }
    }

    await updateDocument(updatePayload);
    if (replacedStoragePath && replacedStoragePath !== updatePayload.storagePath) {
      deleteMaterialFile(replacedStoragePath).catch((error) => {
        console.warn("No se pudo limpiar el archivo anterior del material.", error);
      });
    }
    if (replacedImageStoragePath && replacedImageStoragePath !== updatePayload.imageStoragePath) {
      deleteMaterialFile(replacedImageStoragePath).catch((error) => {
        console.warn("No se pudo limpiar la imagen anterior del material.", error);
      });
    }
    updateMaterialEverywhere(updatedMaterial._id, (item) => ({
      ...item,
      title: updatedMaterial.title,
      subject: updatePayload.subject,
      subjects: updatePayload.subjects,
      format: updatePayload.format,
      level: updatedMaterial.level,
      source: updatePayload.source ?? item.source,
      externalUrl: updatePayload.clearExternalUrl ? undefined : updatePayload.externalUrl ?? item.externalUrl,
      storageBucket: updatePayload.clearStorageFile ? undefined : updatePayload.storageBucket ?? item.storageBucket,
      storagePath: updatePayload.clearStorageFile ? undefined : updatePayload.storagePath ?? item.storagePath,
      imageStorageBucket: nextImageFields.imageStorageBucket ?? item.imageStorageBucket,
      imageStoragePath: nextImageFields.imageStoragePath ?? item.imageStoragePath,
      imageFileName: nextImageFields.imageFileName ?? item.imageFileName,
      fileName: updatePayload.clearStorageFile ? undefined : updatePayload.fileName ?? item.fileName,
      mimeType: updatePayload.clearStorageFile ? undefined : updatePayload.mimeType ?? item.mimeType,
      fileSize: updatePayload.clearStorageFile ? undefined : updatePayload.fileSize ?? item.fileSize,
      updatedAt: Date.now(),
    }));
    adjustDisplayedFacets(originalMaterial, -1);
    adjustDisplayedFacets({
      ...updatedMaterial,
      subject: updatePayload.subject,
      subjects: updatePayload.subjects,
      format: updatePayload.format,
      level: updatedMaterial.level,
      externalUrl: updatePayload.clearExternalUrl ? undefined : updatePayload.externalUrl ?? updatedMaterial.externalUrl,
      storagePath: updatePayload.clearStorageFile ? undefined : updatePayload.storagePath ?? updatedMaterial.storagePath,
      imageStoragePath: nextImageFields.imageStoragePath ?? updatedMaterial.imageStoragePath,
      fileName: updatePayload.clearStorageFile ? undefined : updatePayload.fileName ?? updatedMaterial.fileName,
    }, 1);
  }

  async function deleteMaterial(material) {
    if (!canManageMaterials) throw new Error("Solo administradores pueden borrar materiales.");
    removeMaterialEverywhere(material._id);
    adjustDisplayedFacets(material, -1);
    try {
      await deleteDocument({ id: material._id, userEmail: currentUser.email });
    } catch (error) {
      const message = String(error?.message ?? "");
      if (!message.includes("Documento no disponible")) {
        insertMaterialEverywhere(material);
        adjustDisplayedFacets(material, 1);
        throw error;
      }
    }

    Promise.all([
      deleteMaterialFile(material.storagePath),
      deleteMaterialFile(material.imageStoragePath),
    ]).catch((error) => {
      console.warn("No se pudo limpiar un archivo del material borrado.", error);
    });
  }

  function adjustDisplayedFacets(material, delta) {
    void material;
    void delta;
  }

  return (
    <MaterialsView
      materials={materials}
      subjects={materialSubjects}
      watermarkText={buildMaterialWatermark(currentUser)}
      viewerUserId={currentUser.email}
      isAdminUser={isAdminUser}
      remoteStatus={!canLoadMaterials ? "Selecciona tus materias para cargar la biblioteca" : materialCatalog.status === "LoadingFirstPage" ? "Creando caché local" : ""}
      canAddMaterial={canAddMaterials}
      canManageMaterials={canManageMaterials}
      canAddProtectedPdf={canAddProtectedMaterials}
      search={search}
      format={format}
      level={level}
      subject={subject}
      sort={sort}
      savedOnly={savedOnly}
      onSearchChange={onSearchChange}
      onFormatChange={onFormatChange}
      onLevelChange={onLevelChange}
      onSubjectChange={onSubjectChange}
      onSortChange={onSortChange}
      onSavedOnlyChange={onSavedOnlyChange}
      onAddMaterial={addMaterial}
      onEditMaterial={editMaterial}
      onDeleteMaterial={deleteMaterial}
      onToggleSaved={toggleMaterialSaved}
      onRateMaterial={rateMaterial}
      onClearMaterialRating={clearMaterialRating}
      onMaterialOpen={registerMaterialView}
      onBeforeOpenMaterial={requestMaterialAccess}
      getMaterialAccessBadge={getMaterialAccessBadge}
      countStats={displayedFacets}
      hasMore={hasMoreMaterials}
      isLoadingFirst={isLoadingFirstPage}
      isLoadingMore={isLoadingMore}
      onLoadMore={loadMoreMaterialsPage}
    />
  );
}

function removeMaterialRows(rows, materialId) {
  return rows.filter((row) => row._id !== materialId);
}

function composeVisibleMaterialRows(remoteRows = [], localRows = [], hiddenRowIds = new Set(), listArgs = {}) {
  const mergedRows = mergeMaterialRows(remoteRows, localRows, hiddenRowIds);
  return sortMaterialRows(mergedRows.filter((row) => materialMatchesListFilters(row, listArgs)), listArgs.sort);
}

function mergeMaterialRows(remoteRows = [], localRows = [], hiddenRowIds = new Set()) {
  const mergedRows = [
    ...localRows,
    ...remoteRows,
  ].filter((row) => !hiddenRowIds.has(row._id));
  const seenIds = new Set();
  return mergedRows.filter((row) => {
    if (!row?._id || seenIds.has(row._id)) return false;
    seenIds.add(row._id);
    return true;
  });
}

function upsertLocalMaterialRow(rows, row, listArgs = {}) {
  return sortMaterialRows([row, ...removeMaterialRows(rows, row._id)], listArgs.sort);
}

function insertMaterialRow(rows, row, listArgs = {}) {
  const sorted = upsertLocalMaterialRow(rows, row, listArgs);
  const limit = Math.min(Math.max(listArgs.limit ?? sorted.length, 1), 60);
  return sorted.slice(0, limit);
}

function findMaterialRow(materialId, localRows = [], remoteRows = []) {
  return localRows.find((row) => row._id === materialId) ?? remoteRows.find((row) => row._id === materialId) ?? null;
}

function sortMaterialRows(rows, sort = "Recientes") {
  const copy = [...rows];
  if (normalizeMaterialSort(sort).startsWith("mas antiguo")) {
    return copy.sort((left, right) => (left.createdAt ?? 0) - (right.createdAt ?? 0));
  }
  if (normalizeMaterialSort(sort) === "mas vistos") {
    return copy.sort((left, right) =>
      (right.viewCount ?? 0) - (left.viewCount ?? 0) ||
      (right.createdAt ?? 0) - (left.createdAt ?? 0),
    );
  }
  return copy.sort((left, right) => (right.createdAt ?? 0) - (left.createdAt ?? 0));
}

function normalizeMaterialSort(sort) {
  return String(sort ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function materialMatchesListFilters(row, listArgs = {}) {
  const format = listArgs.format && listArgs.format !== "Todos" ? listArgs.format : null;
  const level = listArgs.level && listArgs.level !== "Todos" ? listArgs.level : null;
  const subject = listArgs.subject && listArgs.subject !== "Todas" ? listArgs.subject : null;
  const search = listArgs.search;

  if (listArgs.savedOnly && !row.saved) return false;
  if (format && !materialFormatMatches(row.format, format)) return false;
  if (level && row.level !== level) return false;
  if (subject && !materialSubjectIds(row).includes(subject)) return false;
  if (!search) return true;

  return matchesFuzzySearch(search, [row.title, materialSubjectIds(row).join(" "), row.format, row.level, row.fileName]);
}

function materialMatchesFacetBase(row, facetArgs = {}) {
  if (facetArgs.savedOnly) return Boolean(row.saved);
  const search = facetArgs.search;
  if (!search) return true;
  return matchesFuzzySearch(search, [row.title, materialSubjectIds(row).join(" "), row.format, row.level, row.fileName]);
}

function materialMatchesFacetFilters(row, facetArgs = {}) {
  const format = facetArgs.format && facetArgs.format !== "Todos" ? facetArgs.format : null;
  const level = facetArgs.level && facetArgs.level !== "Todos" ? facetArgs.level : null;
  const subject = facetArgs.subject && facetArgs.subject !== "Todas" ? facetArgs.subject : null;

  if (format && !materialFormatMatches(row.format, format)) return false;
  if (level && row.level !== level) return false;
  if (subject && !materialSubjectIds(row).includes(subject)) return false;
  return true;
}

function materialMatchesFormatFacetContext(row, facetArgs = {}) {
  const level = facetArgs.level && facetArgs.level !== "Todos" ? facetArgs.level : null;
  const subject = facetArgs.subject && facetArgs.subject !== "Todas" ? facetArgs.subject : null;
  if (level && row.level !== level) return false;
  if (subject && !materialSubjectIds(row).includes(subject)) return false;
  return true;
}

function materialMatchesLevelFacetContext(row, facetArgs = {}) {
  const format = facetArgs.format && facetArgs.format !== "Todos" ? facetArgs.format : null;
  const subject = facetArgs.subject && facetArgs.subject !== "Todas" ? facetArgs.subject : null;
  if (format && !materialFormatMatches(row.format, format)) return false;
  if (subject && !materialSubjectIds(row).includes(subject)) return false;
  return true;
}

function materialMatchesSubjectFacetContext(row, facetArgs = {}) {
  const format = facetArgs.format && facetArgs.format !== "Todos" ? facetArgs.format : null;
  const level = facetArgs.level && facetArgs.level !== "Todos" ? facetArgs.level : null;
  if (format && !materialFormatMatches(row.format, format)) return false;
  if (level && row.level !== level) return false;
  return true;
}

function buildFacetStatsFromRows(rows = [], facetArgs = {}) {
  const visibleRows = rows.filter((row) => materialMatchesFacetBase(row, facetArgs));
  const filteredRows = visibleRows.filter((row) => materialMatchesFacetFilters(row, facetArgs));
  const formatContextRows = visibleRows.filter((row) => materialMatchesFormatFacetContext(row, facetArgs));
  const levelContextRows = visibleRows.filter((row) => materialMatchesLevelFacetContext(row, facetArgs));
  const subjectContextRows = visibleRows.filter((row) => materialMatchesSubjectFacetContext(row, facetArgs));

  return {
    total: visibleRows.length,
    filteredTotal: filteredRows.length,
    formatTotal: formatContextRows.length,
    levelTotal: levelContextRows.length,
    subjectTotal: subjectContextRows.length,
    formats: countRowsBy(formatContextRows, "format"),
    levels: countRowsBy(levelContextRows, "level"),
    subjects: countRowsBySubjects(subjectContextRows),
  };
}

function countRowsBy(rows, key) {
  return rows.reduce((counts, row) => {
    const value = key === "format" ? normalizeMaterialFormatLocal(row?.[key]) : row?.[key];
    if (value) counts[value] = (counts[value] ?? 0) + 1;
    return counts;
  }, {});
}

function countRowsBySubjects(rows) {
  return rows.reduce((counts, row) => {
    for (const subjectId of materialSubjectIds(row)) {
      counts[subjectId] = (counts[subjectId] ?? 0) + 1;
    }
    return counts;
  }, {});
}

function adjustFacetCount(counts = {}, key, delta) {
  if (!key) return counts ?? {};
  const nextCounts = { ...(counts ?? {}) };
  const nextValue = Math.max(0, (nextCounts[key] ?? 0) + delta);
  if (nextValue === 0) {
    delete nextCounts[key];
  } else {
    nextCounts[key] = nextValue;
  }
  return nextCounts;
}

function adjustFacetSubjectCounts(counts = {}, subjectIds, delta) {
  let nextCounts = { ...(counts ?? {}) };
  for (const subjectId of subjectIds) {
    nextCounts = adjustFacetCount(nextCounts, subjectId, delta);
  }
  return nextCounts;
}

function materialSubjectIds(row) {
  if (Array.isArray(row?.subjects) && row.subjects.length > 0) {
    return Array.from(new Set(row.subjects.filter(Boolean)));
  }
  return row?.subject ? [row.subject] : [];
}

function normalizeMaterialFormatLocal(format) {
  if (format === "Guia" || format === "Guía") return "Guía";
  if (format === "Presentacion" || format === "Presentación") return "Presentación";
  return format;
}

function materialFormatMatches(actualFormat, selectedFormat) {
  return normalizeMaterialFormatLocal(actualFormat) === normalizeMaterialFormatLocal(selectedFormat);
}

function toOptimisticDocumentRow(id, document, timestamp, ownerEmail) {
  const { userEmail, ...fields } = document;
  return {
    _id: id,
    ...fields,
    saved: false,
    viewCount: 0,
    ratingAverage: 0,
    ratingCount: 0,
    userRating: null,
    ownerId: ownerEmail,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function estimateJsonBytes(value) {
  try {
    return new Blob([JSON.stringify(value)]).size;
  } catch {
    try {
      return JSON.stringify(value).length;
    } catch {
      return 0;
    }
  }
}

function formatApproxBytes(bytes) {
  const kb = bytes / 1024;
  if (kb < 1024) return `${bytes} B (${kb.toFixed(2)} KB)`;
  return `${bytes} B (${(kb / 1024).toFixed(3)} MB)`;
}

function ConvexUserProfileSync({ currentUser, onUserUpdate }) {
  const ensureProfile = useMutation(api.users.ensureProfile);
  const remoteProfile = useQuery(api.users.getProfile, currentUser?.email ? { email: currentUser.email } : "skip");

  useEffect(() => {
    if (!currentUser?.email || !remoteProfile) return;
    const needsProfile = remoteProfile.pendingCreation;
    const needsSybitsInitialization = typeof remoteProfile.sybitsInitializedAt !== "number";
    const needsSubjectUsesInitialization = typeof remoteProfile.subjectUsesInitializedAt !== "number";
    if (!needsProfile && !needsSybitsInitialization && !needsSubjectUsesInitialization) return;
    ensureProfile(toProfileArgs(currentUser)).catch((error) => {
      console.warn("No se pudo preparar el perfil del usuario.", error);
    });
  }, [currentUser, ensureProfile, remoteProfile?.pendingCreation, remoteProfile?.sybitsInitializedAt, remoteProfile?.subjectUsesInitializedAt]);

  useEffect(() => {
    if (!remoteProfile) return;
    const remoteFields = Object.fromEntries(
      Object.entries({
        firstName: remoteProfile.firstName,
        lastName: remoteProfile.lastName,
        nationalId: remoteProfile.nationalId,
        phone: remoteProfile.phone,
        careers: remoteProfile.careers,
        plan: remoteProfile.plan,
        sybitsBalance: remoteProfile.sybitsBalance,
        subjectUseBalance: remoteProfile.subjectUseBalance,
      }).filter(([, value]) => value !== undefined && value !== null && value !== ""),
    );
    const changed = Object.entries(remoteFields).some(([field, value]) =>
      JSON.stringify(currentUser[field]) !== JSON.stringify(value),
    );
    if (!changed) return;
    const nextUser = { ...currentUser, ...remoteFields };
    onUserUpdate(nextUser);
  }, [currentUser, onUserUpdate, remoteProfile]);

  return null;
}

function fromConvexDocument(row) {
  return {
    _id: row._id,
    id: row._id,
    title: row.title,
    subject: row.subject,
    subjects: row.subjects ?? (row.subject ? [row.subject] : []),
    format: normalizeMaterialFormatLocal(row.format),
    source: row.source,
    externalUrl: row.externalUrl,
    storagePath: row.storagePath,
    imageStoragePath: row.imageStoragePath,
    imageFileName: row.imageFileName,
    fileName: row.fileName,
    mimeType: row.mimeType,
    fileSize: row.fileSize,
    level: row.level,
    viewCount: row.viewCount ?? 0,
    ratingAverage: row.ratingAverage ?? 0,
    ratingCount: row.ratingCount ?? 0,
    userRating: row.userRating ?? 0,
    saved: row.saved,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    updated: row.updatedAt ? new Date(row.updatedAt).toISOString().slice(0, 10) : "",
  };
}

function optimisticRatingPatch(material, rating) {
  const previousUserRating = material.userRating ?? 0;
  const previousCount = material.ratingCount ?? 0;
  const previousAverage = material.ratingAverage ?? 0;
  const nextCount = previousUserRating ? previousCount : previousCount + 1;
  const previousTotal = previousAverage * previousCount;
  const nextTotal = previousUserRating
    ? previousTotal - previousUserRating + rating
    : previousTotal + rating;

  return {
    ...material,
    userRating: rating,
    ratingCount: nextCount,
    ratingAverage: nextCount ? nextTotal / nextCount : rating,
  };
}

function optimisticRemoveRatingPatch(material) {
  const previousUserRating = material.userRating ?? 0;
  if (!previousUserRating) return material;
  const previousCount = material.ratingCount ?? 0;
  const previousAverage = material.ratingAverage ?? 0;
  const nextCount = Math.max(0, previousCount - 1);
  const nextTotal = Math.max(0, previousAverage * previousCount - previousUserRating);

  return {
    ...material,
    userRating: 0,
    ratingCount: nextCount,
    ratingAverage: nextCount ? nextTotal / nextCount : 0,
  };
}

function filterSubjectsForUserCareers(subjectList, user, canSeeAll = false) {
  const selectedCareers = Array.isArray(user?.careers) ? user.careers.filter(Boolean) : [];
  const selectedSubjects = getSelectedSubjectCodeSet(user, canSeeAll);
  if (canSeeAll || user?.userType === "admin" || selectedCareers.length === 0) return subjectList;
  const allowedCareers = new Set(selectedCareers);
  return subjectList.filter((subject) => {
    if (!Array.isArray(subject.careers) || subject.careers.length === 0) return false;
    const belongsToCareer = subject.careers.some((career) => allowedCareers.has(career.id));
    if (!belongsToCareer) return false;
    return !selectedSubjects || selectedSubjects.has(subject.id) || selectedSubjects.has(subject.code);
  });
}

function getSharedStatusUpdates(sourceFlow, targetFlow, changes) {
  const sourceCourses = sourceFlow?.periods?.flat() ?? [];
  const targetCourses = targetFlow?.periods?.flat() ?? [];
  const updates = {};

  changes.forEach(({ courseCode, status }) => {
    const source = sourceCourses.find((course) => `COURSE::${course.id}` === courseCode);
    if (!source) return;
    if (source.code === "FGE") {
      if (sourceFlow?.id !== targetFlow?.id) return;
      const matchingSlot = targetCourses.find((course) => course.id === source.id);
      if (matchingSlot) updates[`COURSE::${matchingSlot.id}`] = status;
      return;
    }
    targetCourses.forEach((course) => {
      if (normalizeSharedCourseName(course.name) === normalizeSharedCourseName(source.name)) {
        updates[`COURSE::${course.id}`] = status;
      }
    });
  });

  return updates;
}

function normalizeSharedCourseName(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function getSelectedSubjectCodeSet(user, canSeeAll = false) {
  if (canSeeAll || user?.userType === "admin") return null;
  const selectedSubjectCodes = Array.isArray(user?.selectedSubjectCodes)
    ? user.selectedSubjectCodes.filter(Boolean)
    : [];
  return new Set(selectedSubjectCodes);
}

function sameStringSetLocal(left = [], right = []) {
  if (left.length !== right.length) return false;
  const rightSet = new Set(right);
  return left.every((item) => rightSet.has(item));
}

function buildToolSubjectsForUser(user, canSeeAll = false) {
  if (canSeeAll) return [{ id: "sub-matematica-basica", name: "Matemática Básica" }];
  const selectedSubjectCodes = Array.isArray(user?.selectedSubjectCodes)
    ? user.selectedSubjectCodes.filter(Boolean)
    : [];
  if (selectedSubjectCodes.length === 0) return subjects;
  const allowedToolSubjects = [];
  if (selectedSubjectCodes.includes("FBTMM01")) {
    allowedToolSubjects.push({ id: "sub-matematica-basica", name: "Matemática Básica" });
  }
  return allowedToolSubjects.length ? allowedToolSubjects : [{ id: "__sin_herramientas__", name: "Sin herramientas disponibles" }];
}

function formatSubjectOptionMeta(subject) {
  const careerNames = Array.isArray(subject?.careers)
    ? subject.careers.map((career) => career.name.replace("Ingeniería ", "")).join(", ")
    : "";
  return [subject?.code, careerNames].filter(Boolean).join(" · ");
}

function buildMaterialWatermark(user) {
  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim();
  const identity = [fullName, user?.email].filter(Boolean).join(" · ");
  const date = new Date().toLocaleDateString("es-VE", { year: "numeric", month: "2-digit", day: "2-digit" });
  return [identity || "Usuario Synapse", date].join(" · ");
}

function ConvexFlowSection({ currentUser, canLoadMaterials = true, canSeeAllCareerSubjects = false, onOpenMaterialInLibrary }) {
  const [career, setCareer] = useState(() => currentUser.careers?.[0] ?? "sistemas");
  const args = useMemo(() => ({ career, userEmail: currentUser.email }), [career, currentUser.email]);
  const flowRevision = useQuery(api.flows.getFlowRevision, args);
  const flowCacheVersion = flowRevision
    ? `${FLOW_CATALOG_VERSION}:shared-course-difficulty-v2:${flowRevision.statusVersion}:${flowRevision.ratingVersion}`
    : undefined;
  const access = useQuery(api.users.getAccess, { email: currentUser.email });
  const libraryState = useQuery(api.documents.libraryRevision, canLoadMaterials ? {} : "skip");
  const libraryRevision = libraryState?.revision ?? 0;
  const catalogScopeKey = useMemo(() => [
    currentUser.email,
    (currentUser.careers ?? []).filter(Boolean).sort().join(","),
    canSeeAllCareerSubjects ? "__all__" : (currentUser.selectedSubjectCodes ?? []).filter(Boolean).sort().join(","),
  ].join("::"), [canSeeAllCareerSubjects, currentUser.careers, currentUser.email, currentUser.selectedSubjectCodes]);
  const materialCatalog = useMaterialCatalog({ userEmail: currentUser.email, scopeKey: catalogScopeKey, serverRevision: libraryRevision, enabled: canLoadMaterials });
  const { data: flowData, isFromCache } = useCachedConvexQuery(api.flows.getFlow, args, "flows.getFlow", {
    initialValue: null,
    ttlMs: 1000 * 60 * 60 * 24 * 30,
    preferCacheMs: 1000 * 60 * 60 * 24 * 30,
    cacheVersion: flowCacheVersion,
    waitForCacheVersion: true,
    logPayloadLabel: "flujograma",
  });
  const { data: careersData } = useCachedConvexQuery(api.flows.listCareers, {}, "flows.listCareers", {
    initialValue: [],
    cacheVersion: FLOW_CATALOG_VERSION,
    ttlMs: 1000 * 60 * 60 * 24 * 30,
    preferCacheMs: 1000 * 60 * 60 * 24,
    logPayloadLabel: "flujograma",
  });
  const setStatus = useMutation(api.flows.setStatus);
  const setPeriodStatuses = useMutation(api.flows.setPeriodStatuses);
  const setDifficultyRating = useMutation(api.flows.setDifficultyRating);
  const [optimisticStatuses, setOptimisticStatuses] = useState({});
  const [difficultyRatingOverrides, setDifficultyRatingOverrides] = useState({});
  const [difficultyRatingError, setDifficultyRatingError] = useState("");
  const [flowStatusError, setFlowStatusError] = useState("");
  const isAdminUser = access?.userType === "admin" || (access === undefined && ADMIN_EMAIL_FALLBACKS.includes(currentUser.email.toLowerCase()));
  const allowedSubjectCodes = getSelectedSubjectCodeSet(currentUser, isAdminUser || canSeeAllCareerSubjects);
  const catalogRows = canLoadMaterials ? materialCatalog.results ?? [] : [];
  const flowMaterialRows = useMemo(() => {
    const scopedRows = allowedSubjectCodes
      ? catalogRows.filter((row) => materialSubjectIds(row).some((subjectId) => allowedSubjectCodes.has(subjectId)))
      : catalogRows;
    return sortMaterialRows(scopedRows, "Recientes");
  }, [allowedSubjectCodes, catalogRows]);
  const flowMaterials = useMemo(() => flowMaterialRows.map(fromConvexDocument), [flowMaterialRows]);
  const allowedCareerIds = isAdminUser && careersData.length
    ? careersData.map((item) => item.id)
    : currentUser.careers?.length ? currentUser.careers : [career];
  const allowedCareers = careersData.length
    ? careersData.filter((item) => allowedCareerIds.includes(item.id))
    : allowedCareerIds.map((id) => ({
      id,
      name: id === "sistemas" ? "Ingeniería de Sistemas" : id === "idiomas" ? "Idiomas Modernos" : id,
    }));

  useEffect(() => {
    if (allowedCareerIds.includes(career)) return;
    setCareer(allowedCareerIds[0] ?? "sistemas");
  }, [allowedCareerIds, career]);

  useEffect(() => {
    if (!flowData?.statuses) return;
    setOptimisticStatuses(flowData.statuses);
  }, [flowData?.id, flowData?.statuses]);

  const difficultyRatings = useMemo(() => {
    const prefix = `${career}::`;
    const overrides = Object.fromEntries(Object.entries(difficultyRatingOverrides)
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, stars]) => [key.slice(prefix.length), stars]));
    return { ...(flowData?.difficultyRatings ?? {}), ...overrides };
  }, [career, difficultyRatingOverrides, flowData?.difficultyRatings]);

  // Only live Convex data can confirm an edit; the local cache may still hold the optimistic value.
  useEffect(() => {
    if (!flowData || isFromCache) return;
    const prefix = `${career}::`;
    setDifficultyRatingOverrides((current) => {
      let next = current;
      for (const [key, stars] of Object.entries(current)) {
        if (!key.startsWith(prefix)) continue;
        const courseCode = key.slice(prefix.length);
        if ((flowData.difficultyRatings?.[courseCode] ?? 0) !== stars) continue;
        if (next === current) next = { ...current };
        delete next[key];
      }
      return next;
    });
  }, [career, flowData?.id, flowData?.difficultyRatings, isFromCache]);

  useEffect(() => {
    if (!flowData?.statuses) return;
    const courseNames = new Map(flowData.periods.flat().map((course) => [course.code, course.name]));
    Object.entries(flowData.statuses).forEach(([courseCode, status]) => {
      const payloadSize = formatApproxBytes(estimateJsonBytes({ [courseCode]: status }));
      console.info(`[Synapse flow] ${courseNames.get(courseCode) ?? courseCode} · ${payloadSize}`);
    });
  }, [flowData?.id, flowData?.statuses, flowData?.periods]);

  async function updateStatus(courseCode, status, courseName = courseCode) {
    const previousStatus = optimisticStatuses[courseCode] ?? flowData?.statuses?.[courseCode] ?? "Sin estado guardado";
    setOptimisticStatuses((current) => ({ ...current, [courseCode]: status }));
    allowedCareerIds.forEach((careerId) => {
      const careerArgs = { career: careerId, userEmail: currentUser.email };
      const cachedFlow = readConvexCache("flows.getFlow", careerArgs, { allowStale: true, fallback: null })
        ?? (careerId === career ? flowData : null);
      if (!cachedFlow) return;
      const statusUpdates = getSharedStatusUpdates(flowData, cachedFlow, [{ courseCode, status }]);
      writeConvexCache("flows.getFlow", careerArgs, {
        ...cachedFlow,
        statuses: { ...(cachedFlow.statuses ?? {}), ...statusUpdates },
      }, { version: getConvexCacheMeta("flows.getFlow", careerArgs)?.version });
    });
    const payload = { userEmail: currentUser.email, career, courseCode, status };
    const requestSize = estimateJsonBytes(payload);
    const result = await setStatus(payload);
    const responseSize = estimateJsonBytes(result);
    const changeLabel = previousStatus === status ? "sin cambios" : status;
    console.info(`[Synapse flujograma] ${courseName}: ${changeLabel}; solicitud ${formatApproxBytes(requestSize)}, respuesta ${formatApproxBytes(responseSize)}, filas insertadas ${result?.rowsInserted ?? 0}, filas actualizadas ${result?.rowsUpdated ?? 0}.`);
  }

  async function updatePeriodStatuses(changes) {
    const previousStatuses = optimisticStatuses;
    const nextStatuses = { ...previousStatuses, ...Object.fromEntries(changes.map(({ courseCode, status }) => [courseCode, status])) };
    setOptimisticStatuses(nextStatuses);
    setFlowStatusError("");
    const cachedFlows = [];
    allowedCareerIds.forEach((careerId) => {
      const careerArgs = { career: careerId, userEmail: currentUser.email };
      const cachedFlow = readConvexCache("flows.getFlow", careerArgs, { allowStale: true, fallback: null })
        ?? (careerId === career ? flowData : null);
      if (!cachedFlow) return;
      const statusUpdates = getSharedStatusUpdates(flowData, cachedFlow, changes);
      const nextFlow = { ...cachedFlow, statuses: { ...(cachedFlow.statuses ?? {}), ...statusUpdates } };
      cachedFlows.push({ careerArgs, cachedFlow });
      writeConvexCache("flows.getFlow", careerArgs, nextFlow, { version: getConvexCacheMeta("flows.getFlow", careerArgs)?.version });
    });

    try {
      const payload = {
        userEmail: currentUser.email,
        career,
        changes: changes.map(({ courseCode, status }) => ({ courseCode, status })),
      };
      const requestSize = estimateJsonBytes(payload);
      const result = await setPeriodStatuses(payload);
      console.info(`[Synapse flujograma] Periodo: ${result?.changedCount ?? changes.length} materias actualizadas; solicitud ${formatApproxBytes(requestSize)}, respuesta ${formatApproxBytes(estimateJsonBytes(result))}.`);
    } catch (error) {
      setOptimisticStatuses(previousStatuses);
      cachedFlows.forEach(({ careerArgs, cachedFlow }) => writeConvexCache("flows.getFlow", careerArgs, cachedFlow, { version: getConvexCacheMeta("flows.getFlow", careerArgs)?.version }));
      setFlowStatusError(error?.message ?? "No se pudieron guardar los estados del periodo.");
    }
  }

  async function updateDifficultyRating(courseCode, stars) {
    if (!isAdminUser) return;
    const previousRatings = difficultyRatings;
    const previousRating = previousRatings[courseCode] ?? 0;
    const overrideKey = `${career}::${courseCode}`;
    const nextRatings = { ...previousRatings };
    if (stars === 0) delete nextRatings[courseCode];
    else nextRatings[courseCode] = stars;
    const flowArgs = { career, userEmail: currentUser.email };
    setDifficultyRatingOverrides((current) => ({ ...current, [overrideKey]: stars }));
    setDifficultyRatingError("");
    const cachedFlow = readConvexCache("flows.getFlow", flowArgs, { allowStale: true, fallback: null }) ?? flowData;
    if (cachedFlow) {
      writeConvexCache("flows.getFlow", flowArgs, { ...cachedFlow, difficultyRatings: nextRatings }, { version: getConvexCacheMeta("flows.getFlow", flowArgs)?.version });
    }

    try {
      const payload = { adminEmail: currentUser.email, career, courseCode, stars };
      const result = await setDifficultyRating(payload);
      if (result?.changed !== false) clearConvexCache("flows.listCourses");
      console.info(`[Synapse flujograma] Dificultad ${courseCode}: solicitud ${formatApproxBytes(estimateJsonBytes(payload))}, respuesta ${formatApproxBytes(estimateJsonBytes(result))}.`);
    } catch (error) {
      setDifficultyRatingOverrides((current) => {
        const next = { ...current };
        if (previousRating === 0) delete next[overrideKey];
        else next[overrideKey] = previousRating;
        return next;
      });
      setDifficultyRatingError(error?.message ?? "No se pudo guardar la dificultad de la materia.");
      const latestCachedFlow = readConvexCache("flows.getFlow", flowArgs, { allowStale: true, fallback: cachedFlow });
      if (latestCachedFlow) {
        const restoredRatings = { ...(latestCachedFlow.difficultyRatings ?? {}) };
        if (previousRating === 0) delete restoredRatings[courseCode];
        else restoredRatings[courseCode] = previousRating;
        writeConvexCache("flows.getFlow", flowArgs, { ...latestCachedFlow, difficultyRatings: restoredRatings }, { version: getConvexCacheMeta("flows.getFlow", flowArgs)?.version });
      }
    }
  }

  if (!flowData) {
    return (
      <section className="workspace">
        <div className="workspace-header">
          <div>
            <p className="eyebrow">Flujograma</p>
            <h1>Cargando flujograma</h1>
            <p>Buscando la información académica guardada para tu cuenta.</p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <FlowView
      flowPeriods={flowData.periods}
      flowStatuses={optimisticStatuses}
      difficultyRatings={difficultyRatings}
      isAdmin={isAdminUser}
      flowProgram={flowData}
      materials={flowMaterials}
      careers={allowedCareers}
      selectedCareer={career}
      cacheStatus={isFromCache ? "Vista guardada localmente" : "Datos actualizados"}
      onCareerChange={setCareer}
      onStatusChange={updateStatus}
      onPeriodStatusChange={updatePeriodStatuses}
      onDifficultyRatingChange={updateDifficultyRating}
      difficultyRatingError={difficultyRatingError}
      flowStatusError={flowStatusError}
      onOpenMaterialInLibrary={onOpenMaterialInLibrary}
    />
  );
}

function toProfileArgs(user) {
  const args = {
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    nationalId: user.nationalId,
    phone: user.phone,
    careers: Array.isArray(user.careers) ? user.careers : undefined,
  };
  return Object.fromEntries(Object.entries(args).filter(([, value]) => value !== undefined && value !== ""));
}

function filterMaterials(materials, search, format, level = "Todos", subject = "Todas") {
  return materials.filter((material) => {
    const subjectIds = materialSubjectIds(material);
    const matchesSearch = matchesFuzzySearch(search, [material.title, subjectIds.join(" "), material.format, material.source, material.level]);
    const matchesFormat = format === "Todos" || material.format === format;
    const matchesLevel = level === "Todos" || material.level === level;
    const matchesSubject = subject === "Todas" || subjectIds.includes(subject);
    return matchesSearch && matchesFormat && matchesLevel && matchesSubject;
  });
}
