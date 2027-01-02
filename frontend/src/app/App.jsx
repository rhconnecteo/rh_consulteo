import "../styles/sidebar-compact.css";
import "../styles/module-colors.css";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import LoginPage from "../modules/authentification/Loginpage.jsx";
import { CONSULTEO_LOGO_BASE64 } from "../assets/consulteoLogo.js";
import Icon from "../shared/Icon.jsx";
import useSidebarNotifications from "../shared/useSidebarNotifications.js";
import {PersonalSpace, TeamSpace, FirstPassword} from "../modules/identity/IdentityPages.jsx";
import { preloadCantineData } from "../modules/cantine/cantineData.js";
import {
  SOUND_CHOICES,
  NotificationSoundProvider,
  useNotificationSoundControl,
} from "../shared/useNotificationSound.jsx";

const Hospitalisation = lazy(() => import('../modules/absences/Hospitalisation.jsx'));
const ServicesRhPage = lazy(() => import("../modules/services_rh/ServicesRhPage.jsx"));
const SanctionPage = lazy(() => import("../modules/sanction_rh/SanctionPage.jsx"));
const CantinePage = lazy(() => import("../modules/cantine/CantinePage.jsx"));
const TransportPage = lazy(() => import("../modules/transport/TransportPage.jsx"));
const AdminPage = lazy(() => import("../modules/administration/AdminPage.jsx"));
const Consultation = lazy(() => import("../modules/consultation/Consultation.jsx").then((module) => ({
  default: module.default,
})));
const RhInformationSettings = lazy(() => import("../modules/information_rh/RhInformationSettings.jsx"));

const SESSION_EXPIRED = "Votre session a expiré. Veuillez vous reconnecter.";
const MODULES = [
  { id:"mon-espace",label:"Mon espace",icon:"documents" },
  { id:"mon-equipe",label:"Mon équipe",icon:"management" },
  { id: "sanction-rh", label: "Sanction RH", icon: "scale" },
  { id: "consultation", label: "Consultation", icon: "stethoscope" },
  { id: "cantine", label: "Cantine", icon: "cantine" },
  { id: "transport", label: "Transport", icon: "transport" },
  { id: "services-rh", label: "Services RH", icon: "documents" },
  { id: "hospitalisation", label: "Hospitalisation", icon: "hospital" },
  { id: "arret-maladie", label: "Arrêt maladie", icon: "medical" },
  { id: "conge-maternite", label: "Congé de maternité", icon: "maternity" },
  { id: "administration", label: "Administration", icon: "management" },
];

const APP_SHELL_CSS = `
  .app-sidebar-notification-count {margin-left:auto; flex:none; min-width:19px; height:19px; padding:0 5px; display:inline-flex; align-items:center; justify-content:center; border-radius:11px; background:#d82542; color:white; font-size:10px; font-weight:800; font-variant-numeric:tabular-nums; line-height:1; box-shadow:0 2px 5px #2d142850; border:1px solid #ffffff65;}
  @media(min-width:601px){.app-sidebar.is-collapsed .app-sidebar-notification-count{position:absolute;right:1px;top:0;margin:0;min-width:17px;height:17px;padding:0 3px;font-size:9px;}}
  @media(min-width:601px) and (max-width:900px){.app-sidebar .app-sidebar-notification-count{position:absolute;right:1px;top:0;margin:0;}}
  @media(max-width:600px){.app-sidebar .app-sidebar-notification-count{margin-left:0;}}
  .app-sidebar-group { display:grid; gap:5px; min-width:0; }
  .app-sidebar-group-title { color:#a8bdd0; font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:.09em; padding:12px 10px 4px; }
  .app-sidebar.is-collapsed .app-sidebar-group-title { display:none; }
  .app-sidebar-nav { overflow-y:auto; min-height:0; }
  @media(max-width:900px){ .app-sidebar-group-title{display:none;} }
  @media(max-width:600px){ .app-sidebar-group{display:flex; flex:none;} }

  html, body, #root { height: 100%; width: 100%; max-width: none; margin: 0; padding: 0; display: block; }
  body { overflow: hidden; }
  .app-shell { display: flex; width: 100%; height: 100vh; overflow: hidden; background: #F2F5F3; }
  .app-main { flex: 1 1 auto; min-width: 0; height: 100vh; overflow: auto; background: #F3F7F6; }
  .app-main > .rdv-page { width: 100%; }
  .app-sidebar { position: relative; z-index: 20; display: flex; flex: 0 0 20%; min-width: 220px; max-width: 320px; flex-direction: column; gap: 12px; box-sizing: border-box; padding: 20px 14px; border-right: 1px solid rgba(255,255,255,.08); background: linear-gradient(165deg,#14343B,#102F36 58%,#0D2930); color: #fff; box-shadow: 8px 0 28px rgba(13,41,48,.08); }
  .app-sidebar.is-collapsed { flex-basis: 76px; min-width: 76px; max-width: 76px; padding-inline: 10px; }
  .app-sidebar-brand { display:flex; min-height:52px; align-items:center; justify-content:center; margin-bottom:8px; padding:2px 6px 14px; border-bottom:1px solid rgba(255,255,255,.12); }
  .app-sidebar-brand img { display:block; width:100%; max-width:168px; max-height:48px; height:auto; object-fit:contain; }
  .app-sidebar.is-collapsed .app-sidebar-brand { min-height:48px; padding:0 1px 12px; }
  .app-sidebar.is-collapsed .app-sidebar-brand img { width:48px; max-height:38px; }
  .app-sidebar-nav { display:grid; gap:8px; }
  .app-sidebar-label { max-width:180px; overflow:hidden; opacity:1; text-overflow:ellipsis; white-space:nowrap; }
  .app-sidebar-button,.app-sidebar-toggle,.app-sidebar-settings,.app-sidebar-logout,.app-sidebar-sound { position:relative; display:flex; align-items:center; gap:12px; width:100%; min-height:46px; box-sizing:border-box; padding:10px 12px; border:1px solid transparent; border-radius:12px; background:transparent; color:#DCE9E7; cursor:pointer; font:inherit; font-size:14px; font-weight:600; text-align:left; transition:background .18s ease,color .18s ease,border-color .18s ease,transform .18s ease,box-shadow .18s ease; }
  .app-sidebar-button:hover,.app-sidebar-toggle:hover,.app-sidebar-settings:hover,.app-sidebar-sound:hover { background:rgba(255,255,255,.09); color:#fff; }
  .app-sidebar-button.is-active { border-color:rgba(112,220,207,.24); background:linear-gradient(145deg,#0F7379,#0D626B); color:#fff; box-shadow:5px 6px 14px rgba(3,19,23,.24),inset 2px 2px 5px rgba(255,255,255,.12),inset -2px -2px 5px rgba(3,19,23,.12); }
  .app-sidebar-button.is-active::before { position:absolute; left:-14px; width:3px; height:22px; border-radius:0 4px 4px 0; background:#71DCCE; content:""; }
  .app-sidebar-icon { display:inline-grid; width:24px; height:24px; flex:0 0 24px; place-items:center; border-radius:8px; color:#A9C6C3; text-align:center; }
  .app-sidebar-button.is-active .app-sidebar-icon { color:#B7F1E9; }
  .app-sidebar-label { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .app-sidebar.is-collapsed .app-sidebar-button,.app-sidebar.is-collapsed .app-sidebar-toggle,.app-sidebar.is-collapsed .app-sidebar-settings,.app-sidebar.is-collapsed .app-sidebar-settings-menu .app-sidebar-sound,.app-sidebar.is-collapsed .app-sidebar-settings-menu .app-sidebar-logout { justify-content:center; padding-inline:6px; }
  .app-sidebar.is-collapsed .app-sidebar-label { max-width:0; opacity:0; transform:translateX(-5px); }
  .app-sidebar.is-collapsed .app-sidebar-button.is-active::before { left:-11px; }
  .app-sidebar-spacer { flex:1; }
  .app-sidebar-toggle { justify-content:center; min-height:42px; border-color:rgba(255,255,255,.14); color:#B9D0CE; }
  .app-sidebar-settings-area { position:relative; flex:none; width:100%; }
  .app-sidebar-settings { border-color:rgba(112,220,207,.2); background:rgba(15,115,121,.15); }
  .app-sidebar-settings .app-sidebar-icon,.app-sidebar-sound .app-sidebar-icon { color:#B7F1E9; }
  .app-sidebar-settings-menu { position:absolute; z-index:20; right:0; bottom:calc(100% + 8px); left:0; display:grid; gap:8px; padding:10px; border:1px solid rgba(168,208,202,.2); border-radius:14px; background:#153B41; box-shadow:0 14px 32px rgba(5,16,19,.35); }
  .app-sidebar-settings-menu .app-sidebar-sound,.app-sidebar-settings-menu .app-sidebar-logout { width:100%; min-height:42px; }
  .app-sidebar-settings-menu .app-sidebar-label { display:inline; max-width:none; overflow:visible; opacity:1; transform:none; white-space:normal; }
  .app-sidebar-sound { border-color:rgba(112,220,207,.2); background:rgba(15,115,121,.15); }
  .app-sidebar-sound-error { display:flex; align-items:flex-start; gap:5px; max-width:100%; color:#FFDAD6; font-size:11px; line-height:1.35; }
  .app-sidebar-logout { min-height:46px; border-color:rgba(255,145,135,.2); background:rgba(184,64,61,.13); color:#FFDAD6; }
  .app-sidebar-logout .app-sidebar-icon { color:#FFAAA1; }
  .app-sidebar-logout:hover { transform:translateY(-1px); border-color:rgba(255,145,135,.45); background:linear-gradient(110deg,#A93B3A,#873436); color:#fff; box-shadow:0 8px 20px rgba(5,16,19,.24); }
  .app-sidebar-logout:hover .app-sidebar-icon { color:#fff; }
  .app-sidebar.is-collapsed .app-sidebar-settings-menu { right:0; bottom:calc(100% + 8px); left:0; width:auto; gap:6px; padding:6px; }
  .app-sidebar.is-collapsed .app-sidebar-settings-menu .app-sidebar-label,.app-sidebar.is-collapsed .app-sidebar-settings-menu .app-sidebar-sound-error { display:none; }
  @media (max-width:900px) {
    body { overflow:auto; }
    .app-shell { height:auto; min-height:100vh; overflow:visible; }
    .app-sidebar,.app-sidebar:not(.is-collapsed),.app-sidebar.is-collapsed { position:sticky; top:0; z-index:20; flex:0 0 64px; min-width:64px; max-width:64px; align-items:center; height:100vh; padding:12px 7px; }
    .app-sidebar-brand { padding:2px 0 14px; }
    .app-sidebar-brand img { width:48px; max-height:40px; }
    .app-sidebar-button,.app-sidebar-toggle,.app-sidebar-settings { justify-content:center; padding:9px 5px; }
    .app-sidebar-label { display:none; }
    .app-sidebar-settings-menu .app-sidebar-label { display:inline; }
    .app-sidebar-settings-area { width:100%; }
    .app-sidebar-settings-menu { right:auto; bottom:0; left:calc(100% + 8px); width:min(280px,calc(100vw - 90px)); }
    .app-main { height:auto; min-height:100vh; overflow:visible; }
  }
  @media (max-width:600px) {
    .app-shell { flex-direction:column; }
    .app-sidebar,.app-sidebar:not(.is-collapsed),.app-sidebar.is-collapsed { position:sticky; top:0; z-index:20; flex:0 0 auto; width:100%; min-width:0; max-width:none; min-height:0; height:auto; flex-direction:row; gap:6px; padding:8px 10px; border-right:0; border-bottom:1px solid rgba(255,255,255,.12); }
    .app-sidebar-brand,.app-sidebar-spacer,.app-sidebar-toggle { display:none; }
    .app-sidebar-nav { display:flex; flex:1; min-width:0; gap:5px; overflow-x:auto; overscroll-behavior-x:contain; }
    .app-sidebar-button { flex:0 0 auto; }
    .app-sidebar-button,.app-sidebar-settings { flex:1; width:auto; min-width:0; min-height:42px; justify-content:center; gap:5px; padding:6px; font-size:12px; }
    .app-sidebar-settings-area { position:static; flex:0 0 42px; width:42px; }
    .app-sidebar-settings { width:42px; height:42px; padding:6px; }
    .app-sidebar-settings > .app-sidebar-label,.app-sidebar.is-collapsed .app-sidebar-settings > .app-sidebar-label { display:none; }
    .app-sidebar-settings-menu { top:calc(100% + 8px); right:8px; bottom:auto; left:auto; width:min(280px,calc(100vw - 16px)); }
    .app-sidebar.is-collapsed .app-sidebar-settings-menu { top:calc(100% + 8px); right:8px; bottom:auto; left:auto; width:52px; gap:6px; padding:6px; }
    .app-sidebar-label,.app-sidebar.is-collapsed .app-sidebar-label { display:inline; max-width:140px; opacity:1; transform:none; }
    .app-sidebar-icon { width:20px; height:20px; flex-basis:20px; }
    .app-sidebar-settings-menu .app-sidebar-sound-error { display:flex; }
    .app-main { min-height:calc(100vh - 58px); }
  }
  @media (max-height:760px) and (min-width:901px) { .app-sidebar { position:sticky; top:0; align-self:flex-start; height:100vh; } }
  @media (prefers-reduced-motion:reduce) { .app-sidebar,.app-sidebar-brand img,.app-sidebar-label { transition:none; } }

  .app-sidebar .app-sidebar-settings-menu,.app-sidebar.is-collapsed .app-sidebar-settings-menu{left:calc(100% + 12px);right:auto;bottom:0;width:260px;max-width:calc(100vw - 90px);max-height:75vh;overflow:auto;padding:14px;background:#f0f7f6;color:#173b46;border:1px solid white;box-shadow:8px 12px 28px #15374740;z-index:1000}.app-sidebar .app-sidebar-settings-menu .app-sidebar-label{display:inline!important;color:inherit}.app-sidebar .app-sidebar-settings-menu .app-sidebar-sound{color:#173b46;background:#e1efed;border-color:#d0e3df;justify-content:flex-start}.app-sidebar .app-sidebar-settings-menu .app-sidebar-icon{color:#08766f}.settings-heading{font-size:17px;padding:4px}.settings-audio{display:grid;gap:10px;padding:10px;border-radius:12px;background:#e1efed}.settings-audio label{display:grid;gap:5px;font-size:12px}.settings-audio select{padding:8px;border:1px solid #b5ceca;border-radius:8px;background:#f8fcfb;color:#173b46}.settings-audio input{width:100%;accent-color:#08766f}.app-sidebar .app-sidebar-settings-menu .app-sidebar-logout{color:#a43a3a;background:#fae9e8}@media(max-width:600px){.app-sidebar .app-sidebar-settings-menu,.app-sidebar.is-collapsed .app-sidebar-settings-menu{position:fixed;left:auto;right:12px;bottom:12px;top:auto;width:260px;max-width:calc(100vw - 24px)}}
`;

export default function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem("rdvToken") || "");
  const [role, setRole] = useState(() => sessionStorage.getItem("rdvRole") || "");
  const [username, setUsername] = useState(() => sessionStorage.getItem("rdvUsername") || "");
  const [error, setError] = useState("");
  const [mustChangePassword,setMustChangePassword]=useState(false);
  // Always verify restored sessions with the server before showing business data.
  const [allowedModules, setAllowedModules] = useState(null);
  const [accessError, setAccessError] = useState("");
  const [activeModule, setActiveModule] = useState(() => sessionStorage.getItem("rdvActiveModule") || "");
  const [rhInformationSettingsOpen, setRhInformationSettingsOpen] = useState(false);

  const login = async (credentials) => {
    setError("");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    try {
      let response;
      try {
        response = await fetch(`${window.location.origin}/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(credentials),
          signal: controller.signal,
        });
      } catch (requestError) {
        if (requestError.name === "AbortError") {
          throw new Error("L'API ne répond pas après 10 secondes. Vérifiez que le backend est démarré sur http://localhost:8000.", { cause: requestError });
        }
        throw new Error("Impossible de joindre l'API. Vérifiez que le backend est démarré sur http://localhost:8000.", { cause: requestError });
      }

      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || `La connexion a échoué (HTTP ${response.status}).`);
      if (!data.access_token || !Array.isArray(data.modules) || !["production", "rh", "collaborateur", "support", "hro_sanction", "qvct", "hrbp"].includes(data.role)) {
        throw new Error("Réponse de connexion invalide. Redémarrez le backend et réessayez.");
      }
      sessionStorage.setItem("rdvToken", data.access_token);
      sessionStorage.setItem("rdvRole", data.role);
      sessionStorage.setItem("rdvUsername", data.username || credentials.username);
      setToken(data.access_token);
      setMustChangePassword(!!data.must_change_password);
      setRole(data.role);
      setUsername(data.username || credentials.username);
      setAllowedModules(data.modules);
      setAccessError("");
      const initialModule = defaultModule(data.role, data.modules);
      setActiveModule(initialModule);
      sessionStorage.setItem("rdvActiveModule", initialModule);
    } finally {
      window.clearTimeout(timeout);
    }
  };

  const logout = useCallback((message = "") => {
    sessionStorage.removeItem("rdvToken");
    sessionStorage.removeItem("rdvRole");
    sessionStorage.removeItem("rdvUsername");
    sessionStorage.removeItem("rdvActiveModule");
    setToken("");
    setMustChangePassword(false);
    setRole("");
    setUsername("");
    setError(message);
    setActiveModule("");
    setAllowedModules(null);
    setAccessError("");
    setRhInformationSettingsOpen(false);
  }, []);
  const logoutExpired = useCallback(() => logout(SESSION_EXPIRED), [logout]);

  useEffect(() => {
    if (!token) return undefined;
    let alive = true;
    let inFlight = false;
    let controller;
    const refreshAccess = async () => {
      if (!alive || inFlight || document.hidden) return;
      inFlight = true;
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch("/auth/me", {
          headers: { Authorization: "Bearer " + token },
          cache: "no-store",
          signal: controller.signal,
        });
        if (!alive) return;
        if (response.status === 401) { logoutExpired(); return; }
        if (!response.ok) throw new Error("Impossible de vérifier les droits d’accès.");
        const data = await response.json();
        if (!alive) return;
        if (!Array.isArray(data.modules) || typeof data.role !== "string") throw new Error("Droits d’accès invalides.");
        setAllowedModules((previous) => previous && previous.length === data.modules.length && previous.every((m, i) => m === data.modules[i]) ? previous : data.modules);
        setMustChangePassword(!!data.must_change_password);
        setRole(data.role);
        setUsername(data.username);
        sessionStorage.setItem("rdvRole", data.role);
        sessionStorage.setItem("rdvUsername", data.username);
        setAccessError("");
      } catch {
        if (alive) {
          // Fail closed while the server cannot confirm the current permissions.
          setAllowedModules(null);
          setAccessError("Impossible de vérifier vos accès. Nouvelle tentative automatique…");
        }
      } finally {
        window.clearTimeout(timeout);
        inFlight = false;
      }
    };
    void refreshAccess();
    const interval = window.setInterval(refreshAccess, 2000);
    document.addEventListener("visibilitychange", refreshAccess);
    return () => {
      alive = false;
      controller?.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshAccess);
    };
  }, [token, logoutExpired]);

  const changeActiveModule = useCallback((module) => {
    sessionStorage.setItem("rdvActiveModule", module);
    setActiveModule(module);
  }, []);
  const closeRhInformationSettings = useCallback(
    () => setRhInformationSettingsOpen(false),
    [],
  );
  const warmCantineData = useCallback(() => {
    if (!token || !allowedModules?.includes("cantine")) return;
    void preloadCantineData(token, role)
      .catch((prefetchError) => console.error("Préchargement Cantine impossible :", prefetchError));
  }, [role, token, allowedModules]);



  const notificationCounts = useSidebarNotifications(token, role, allowedModules, logoutExpired);
  const visibleModules = getVisibleModules(allowedModules);
  const canManage = visibleModules.some((item) => item.id === "administration");
  const selectedModule = visibleModules.some((item) => item.id === activeModule)
    ? activeModule : defaultModule(role, allowedModules);

  useEffect(() => {
    if (!token || allowedModules === null || selectedModule === activeModule) return;
    setActiveModule(selectedModule);
    sessionStorage.setItem("rdvActiveModule", selectedModule);
  }, [token, allowedModules, activeModule, selectedModule]);

  useEffect(() => {
    if (!canManage) setRhInformationSettingsOpen(false);
  }, [canManage]);

  if (!token) return <LoginPage onLogin={login} error={error} />;
  if(mustChangePassword) return <FirstPassword token={token} onLogout={logout} onSuccess={()=>logout("Mot de passe modifié. Reconnectez-vous.")}/>;

  const content = allowedModules === null
    ? <ModulePlaceholder title={accessError || "Vérification de vos accès…"} detail={accessError ? "Les modules seront réaffichés dès la reconnexion au serveur." : "Chargement de votre espace personnalisé."} />
    : !selectedModule
    ? <ModulePlaceholder title="Aucun module attribué" detail="Votre compte est connecté. Contactez le RH pour obtenir un accès." />
    : selectedModule === "mon-espace"
    ? <PersonalSpace token={token} onLogout={logoutExpired}/>
    : selectedModule === "mon-equipe"
    ? <TeamSpace token={token} onLogout={logoutExpired}/>
    : selectedModule === "services-rh"
    ? <ServicesRhPage token={token} role={role} onLogout={logout} />
    : ["hospitalisation","arret-maladie","conge-maternite"].includes(selectedModule)
    ? <Hospitalisation key={selectedModule} category={selectedModule} token={token} onLogout={logout} />
    : selectedModule === "sanction-rh"
    ? <SanctionPage token={token} role={role} username={username} onLogout={logout} />
    : selectedModule === "cantine"
    ? <CantinePage token={token} role={role} onLogout={logoutExpired} />
    : selectedModule === "transport"
    ? <TransportPage token={token} role={role} onLogout={logoutExpired} />
    : selectedModule === "administration"
    ? <AdminPage token={token} currentUsername={username} onLogout={logoutExpired} />
    : selectedModule === "consultation"
    ? <Consultation token={token} role={role} username={username} onLogout={logout} />
    : <ModulePlaceholder title="Ce module n’est pas disponible." />;

  return (
    <NotificationSoundProvider>
      <div className="app-shell">
        <style>{APP_SHELL_CSS}</style>
        <AppSidebar
          items={visibleModules}
          notificationCounts={notificationCounts}
          canManage={canManage}
          activeModule={selectedModule}
          onChange={changeActiveModule}
          onWarmCantine={warmCantineData}
          onLogout={() => logout()}
          onOpenRhInformation={() => setRhInformationSettingsOpen(true)}
        />
        <div className="app-main">
          <Suspense key={role + ":" + selectedModule} fallback={<main className="app-module-placeholder"><section className="app-module-placeholder-card"><h1>Chargement…</h1></section></main>}>
            {content}
          </Suspense>
        </div>
        {canManage && rhInformationSettingsOpen && (
          <Suspense fallback={null}>
            <RhInformationSettings
              token={token}
              onClose={closeRhInformationSettings}
              onLogout={logout}
            />
          </Suspense>
        )}
      </div>
    </NotificationSoundProvider>
  );
}

function defaultModule(role, allowedModules) {
  const preferred = allowedModules?.includes("mon-espace") ? "mon-espace" : role === "hro_sanction" ? "sanction-rh"
    : ["qvct", "hrbp"].includes(role) ? "services-rh" : "consultation";
  const visible = getVisibleModules(allowedModules);
  return visible.some((item) => item.id === preferred) ? preferred : (visible[0]?.id || "");
}

function getVisibleModules(allowedModules) {
  return Array.isArray(allowedModules) ? MODULES.filter((item) => allowedModules.includes(item.id)) : [];
}

function ModulePlaceholder({ title, detail }) {
  return (
    <main className="app-module-placeholder">
      <style>{`
        .app-module-placeholder { min-height: 100%; box-sizing: border-box; padding: clamp(20px, 4vw, 48px); color: #14343B; font-family: 'Segoe UI', system-ui, sans-serif; }
        .app-module-placeholder-card { max-width: 760px; padding: clamp(24px, 4vw, 40px); border: 1px solid #DCE8E4; border-radius: 20px; background: #fff; box-shadow: 0 12px 32px rgba(20,52,59,.08); }
        .app-module-placeholder h1 { margin: 0 0 12px; font-size: clamp(24px, 3vw, 34px); }
        .app-module-placeholder p { margin: 0; color: #526963; font-size: 16px; line-height: 1.6; }
        .app-module-placeholder p + p { margin-top: 6px; }
      `}</style>
      <section className="app-module-placeholder-card" aria-labelledby="app-module-placeholder-title">
        <h1 id="app-module-placeholder-title">{title}</h1>
        {detail && <p>{detail}</p>}
      </section>
    </main>
  );
}

function AppSidebar({ items, notificationCounts, canManage, activeModule, onChange, onWarmCantine, onLogout, onOpenRhInformation }) {
  const { enabled: soundEnabled, error: soundError, toggle: toggleSound, sound, volume, chooseSound, changeVolume, preview } = useNotificationSoundControl();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem("rdvSidebarCollapsed") === "true",
  );
  const settingsAreaRef = useRef(null);
  const toggleSidebar = () => {
    const nextCollapsed = !collapsed;
    setCollapsed(nextCollapsed);
    setSettingsOpen(false);
    localStorage.setItem("rdvSidebarCollapsed", String(nextCollapsed));
  };

  useEffect(() => {
    if (!settingsOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!settingsAreaRef.current?.contains(event.target)) setSettingsOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setSettingsOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [settingsOpen]);

  return (
    <aside className={`app-sidebar${collapsed ? " is-collapsed" : ""}`}>
      <div className="app-sidebar-brand">
        <img src={CONSULTEO_LOGO_BASE64} alt="Consulteo" title="Consulteo" />
      </div>
      <nav className="app-sidebar-nav" aria-label="Modules">
        {[["Mon espace",items.filter(i=>["mon-espace","mon-equipe"].includes(i.id))],["Santé & bien-être",items.filter(i=>["consultation","hospitalisation","arret-maladie","conge-maternite"].includes(i.id))],["Services collaborateurs",items.filter(i=>["cantine","transport","services-rh"].includes(i.id))],["Espace manager",items.filter(i=>i.id==="sanction-rh")],["Administration",items.filter(i=>!["mon-espace","mon-equipe","consultation","hospitalisation","arret-maladie","conge-maternite","cantine","transport","sanction-rh","services-rh"].includes(i.id))]].filter(([,group])=>group.length).map(([label,group])=>(
          <div className="app-sidebar-group" key={label}><div className="app-sidebar-group-title">{label}</div>{group.map((item) => (
          <button
            key={item.id}
            data-module={item.id}
            className={`app-sidebar-button${activeModule === item.id ? " is-active" : ""}`}
            type="button"
            title={notificationCounts[item.id] ? `${item.label} · ${notificationCounts[item.id]} en attente` : item.label}
            aria-label={notificationCounts[item.id] ? `${item.label}, ${notificationCounts[item.id]} en attente` : item.label}
            aria-current={activeModule === item.id ? "page" : undefined}
            onPointerEnter={() => {
              if (item.id === "cantine") onWarmCantine();
            }}
            onFocus={() => {
              if (item.id === "cantine") onWarmCantine();
            }}
            onClick={() => {
              setSettingsOpen(false);
              onChange(item.id);
            }}
          >
            <span className="app-sidebar-icon"><Icon name={item.icon} /></span>
            <span className="app-sidebar-label">{item.label}</span>
            {notificationCounts[item.id]>0&&<span className="app-sidebar-notification-count" aria-hidden="true">{notificationCounts[item.id]>99?"99+":notificationCounts[item.id]}</span>}
          </button>
        ))}</div>))}
      </nav>
      <div className="app-sidebar-spacer" />
      <div className="app-sidebar-settings-area" ref={settingsAreaRef}>
        <button
          className="app-sidebar-settings"
          type="button"
          title="Paramètres"
          aria-label="Paramètres"
          aria-expanded={settingsOpen}
          aria-controls="app-sidebar-settings-menu"
          onClick={() => setSettingsOpen((open) => !open)}
        >
          <span className="app-sidebar-icon"><Icon name="settings" /></span>
          <span className="app-sidebar-label">Paramètres</span>
        </button>
        {settingsOpen && (
          <div className="app-sidebar-settings-menu" id="app-sidebar-settings-menu" role="group" aria-label="Paramètres de session">
            <strong className="settings-heading">Paramètres</strong>
            {canManage && (
              <>
                <button
                  className={`app-sidebar-sound${activeModule === "administration" ? " is-active" : ""}`}
                  type="button"
                  title="Administration"
                  aria-label="Administration"
                  aria-current={activeModule === "administration" ? "page" : undefined}
                  onClick={() => {
                    setSettingsOpen(false);
                    onChange("administration");
                  }}
                >
                  <span className="app-sidebar-icon"><Icon name="management" /></span>
                  <span className="app-sidebar-label">Administration</span>
                </button>
                <button
                  className="app-sidebar-sound"
                  type="button"
                  title="Informations RH"
                  aria-label="Informations RH"
                  onClick={() => {
                    setSettingsOpen(false);
                    onOpenRhInformation();
                  }}
                >
                  <span className="app-sidebar-icon"><Icon name="announcement" /></span>
                  <span className="app-sidebar-label">Informations RH</span>
                </button>
              </>
            )}
            <button
              className="app-sidebar-sound"
              type="button"
              title={soundError || (soundEnabled ? "Désactiver le son des notifications" : "Activer le son des notifications")}
              aria-label={soundEnabled ? "Désactiver le son des notifications" : "Activer le son des notifications"}
              aria-pressed={soundEnabled}
              onClick={() => void toggleSound()}
            >
              <span className="app-sidebar-icon"><Icon name={soundEnabled ? "bell" : "bellOff"} /></span>
              <span className="app-sidebar-label">{soundEnabled ? "Désactiver le son" : "Activer le son"}</span>
            </button>
            <div className="settings-audio"><label>Son<select aria-label="Son de notification" value={sound} onChange={e=>chooseSound(e.target.value)}>{Object.entries(SOUND_CHOICES).map(([key,[label]])=><option key={key} value={key}>{label}</option>)}</select></label><label>Volume · {Math.round(volume*100)}%<input type="range" min="0" max="1" step=".1" value={volume} onChange={e=>changeVolume(Number(e.target.value))}/></label><button className="app-sidebar-sound" onClick={()=>void preview()}>Tester le son</button></div>
            {soundError && (
              <span className="app-sidebar-sound-error" role="status" title={soundError}>
                <Icon name="warning" size={16} /> {soundError}
              </span>
            )}
            <button className="app-sidebar-logout" type="button" title="Déconnexion" aria-label="Déconnexion" onClick={onLogout}>
              <span className="app-sidebar-icon"><Icon name="logout" /></span>
              <span className="app-sidebar-label">Déconnexion</span>
            </button>
          </div>
        )}
      </div>
      <button className="app-sidebar-toggle" type="button" title={collapsed ? "Développer la barre latérale" : "Réduire la barre latérale"} onClick={toggleSidebar} aria-label={collapsed ? "Développer la barre latérale" : "Réduire la barre latérale"}>
        {collapsed ? "›" : "‹"}
      </button>
    </aside>
  );
}

