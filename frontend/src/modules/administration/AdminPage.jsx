import { useCallback, useEffect, useState } from "react";

const API = window.location.origin;
const ROLES = [
  ["hro_sanction", "HRO – Sanctions et attestations"],
  ["qvct", "QVCT – Fiches de paie"],
  ["hrbp", "HRBP – MVola"],
  ["rh", "RH"],
  ["production", "Production"],
  ["support", "Support"],
  ["collaborateur", "Collaborateur"],
];

const emptyUser = {
  username: "",
  password: "",
  employee_number: "",
  first_name: "",
  last_name: "",
  email: "",
  role_code: "collaborateur",
};

async function requestJson(path, token, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(data?.detail || `La requête a échoué (HTTP ${response.status}).`);
    error.status = response.status;
    throw error;
  }
  if (data === null) {
    throw new Error("L’API a renvoyé une réponse vide ou invalide.");
  }
  return data;
}

export default function AdminPage({ token, onLogout }) {
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [newUser, setNewUser] = useState(emptyUser);
  const [moduleFilter, setModuleFilter] = useState("");
  const [userFilter, setUserFilter] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [action, setAction] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [appliedFilters, setAppliedFilters] = useState({});
  const [selectedLog, setSelectedLog] = useState(null);
  const [userSearch, setUserSearch] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const handleError = useCallback((requestError) => {
    if (requestError.status === 401) onLogout?.();
    setError(requestError.message || "Une erreur est survenue.");
  }, [onLogout]);

  const loadUsers = useCallback(async () => {
    const data = await requestJson("/admin/users", token);
    if (!Array.isArray(data)) {
      throw new Error("La réponse de l’API pour les utilisateurs n’est pas une liste.");
    }
    setUsers(data);
    setDrafts(Object.fromEntries(data.map((user) => [user.user_id, {
      role_code: user.role_code,
      is_active: user.is_active,
      new_password: "",
    }])));
  }, [token]);

  const loadLogs = useCallback(async (filters = {}) => {
    const params = new URLSearchParams({ limit: "11", offset: String((filters.page || 0)*10) });
    if (filters.start) params.set("start", filters.start+"T00:00:00+03:00");
    if (filters.end) params.set("end", filters.end+"T23:59:59.999999+03:00");
    if (filters.action) params.set("action", filters.action);
    if (filters.search) params.set("search", filters.search);
    if (filters.module) params.set("module", filters.module);
    if (filters.user_id) params.set("actor_user_id", filters.user_id);
    const data = await requestJson(`/admin/audit-logs?${params}`, token);
    if (!Array.isArray(data)) {
      throw new Error("La réponse de l’API pour l’historique n’est pas une liste.");
    }
    setLogs(data.slice(0,10));
    setHasNext(data.length > 10);
    setAppliedFilters(filters);
    setPage(filters.page || 0);
  }, [token]);

  useEffect(() => {
    let active = true;
    Promise.all([loadUsers(), loadLogs()])
      .catch((loadError) => {
        if (active) handleError(loadError);
      });
    return () => { active = false; };
  }, [handleError, loadLogs, loadUsers]);

  const createUser = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await requestJson("/admin/users", token, {
        method: "POST",
        body: JSON.stringify(newUser),
      });
      setNewUser(emptyUser);
      await loadUsers();
      await loadLogs();
      setNotice("Le compte a été créé.");
    } catch (requestError) {
      handleError(requestError);
    } finally {
      setBusy(false);
    }
  };

  const saveUser = async (user) => {
    const draft = drafts[user.user_id];
    if (!draft) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const payload = {
        role_code: draft.role_code,
        is_active: draft.is_active,
      };
      if (draft.new_password) payload.new_password = draft.new_password;
      await requestJson(`/admin/users/${user.user_id}`, token, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      await loadUsers();
      await loadLogs({ module: "users" });
      setNotice(`Le compte ${user.username} a été mis à jour.`);
    } catch (requestError) {
      handleError(requestError);
    } finally {
      setBusy(false);
    }
  };

  const filterLogs = async (event) => {
    event.preventDefault();
    setError("");
    try {
      if (start && end && start > end) throw new Error("La date de début doit précéder la date de fin.");
      await loadLogs({ module: moduleFilter, user_id: userFilter, start, end, action, search });
    } catch (requestError) {
      handleError(requestError);
    }
  };

  const changeDraft = (userId, field, value) => {
    setDrafts((current) => ({
      ...current,
      [userId]: { ...current[userId], [field]: value },
    }));
  };

  return (
    <main className="admin-page">
      <style>{ADMIN_CSS}</style>
      <header className="admin-header">
        <div>
          <p className="admin-eyebrow">ESPACE RH</p>
          <h1>Administration</h1>
          <p>Gérez les accès et consultez les actions enregistrées.</p>
        </div>
      </header>

      {error && <p className="admin-message is-error" role="alert">{error}</p>}
      {notice && <p className="admin-message is-success" role="status">{notice}</p>}

      <div className="admin-kpis">{[["Comptes",users.length],["Actifs",users.filter(u=>u.is_active).length],["Inactifs",users.filter(u=>!u.is_active).length],["Comptes RH",users.filter(u=>u.role_code==="rh").length]].map(([label,value])=><article key={label}><strong>{value}</strong><span>{label}</span></article>)}</div>
      <section className="admin-panel">
        <div className="admin-section-heading">
          <div><h2>Utilisateurs</h2><p>{users.length} compte(s)</p></div>
        </div>
        <form className="admin-create-form" onSubmit={createUser}>
          <label>Nom d’utilisateur<input required minLength={2} maxLength={80} autoComplete="off" value={newUser.username} onChange={(event) => setNewUser({ ...newUser, username: event.target.value })} /></label>
          <label>Mot de passe temporaire<input required type="password" minLength={12} maxLength={256} autoComplete="new-password" value={newUser.password} onChange={(event) => setNewUser({ ...newUser, password: event.target.value })} /></label>
          <label>Matricule<input maxLength={50} value={newUser.employee_number} onChange={(event) => setNewUser({ ...newUser, employee_number: event.target.value })} /></label>
          <label>Prénom<input maxLength={100} value={newUser.first_name} onChange={(event) => setNewUser({ ...newUser, first_name: event.target.value })} /></label>
          <label>Nom<input maxLength={100} value={newUser.last_name} onChange={(event) => setNewUser({ ...newUser, last_name: event.target.value })} /></label>
          <label>Courriel<input type="email" maxLength={255} value={newUser.email} onChange={(event) => setNewUser({ ...newUser, email: event.target.value })} /></label>
          <label>Rôle<select value={newUser.role_code} onChange={(event) => setNewUser({ ...newUser, role_code: event.target.value })}>{ROLES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label>
          <button type="submit" disabled={busy}>Créer le compte</button>
        </form>

        <label>Rechercher un compte<input value={userSearch} onChange={e=>setUserSearch(e.target.value)} placeholder="Nom, matricule, identifiant"/></label>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Compte</th><th>Matricule</th><th>Rôle</th><th>État</th><th>Nouveau mot de passe</th><th /></tr></thead>
            <tbody>
              {users.filter(u=>[u.username,u.employee_number,u.first_name,u.last_name,u.email].join(" ").toLowerCase().includes(userSearch.toLowerCase())).map((user) => {
                const draft = drafts[user.user_id] || {};
                return (
                  <tr key={user.user_id}>
                    <td><strong>{user.username}</strong><small>{[user.first_name, user.last_name].filter(Boolean).join(" ") || user.email || "—"}</small></td>
                    <td>{user.employee_number || "—"}</td>
                    <td><select value={draft.role_code || user.role_code} onChange={(event) => changeDraft(user.user_id, "role_code", event.target.value)}>{ROLES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></td>
                    <td><label className="admin-active"><input type="checkbox" checked={draft.is_active ?? user.is_active} onChange={(event) => changeDraft(user.user_id, "is_active", event.target.checked)} /> {draft.is_active ?? user.is_active ? "Actif" : "Inactif"}</label></td>
                    <td><input aria-label={`Nouveau mot de passe pour ${user.username}`} type="password" minLength={12} autoComplete="new-password" placeholder="12 caractères min." value={draft.new_password || ""} onChange={(event) => changeDraft(user.user_id, "new_password", event.target.value)} /></td>
                    <td><button type="button" disabled={busy} onClick={() => saveUser(user)}>Enregistrer</button></td>
                  </tr>
                );
              })}
              {users.length === 0 && <tr><td colSpan="6">Aucun utilisateur trouvé.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="admin-panel">
        <div className="admin-section-heading">
          <div><h2>Historique des actions</h2><p>{logs.length} événements sur cette page</p></div>
        </div>
        <form className="admin-filters" onSubmit={filterLogs}>
          <label>Du<input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>Au<input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label><label>Action<select value={action} onChange={e=>setAction(e.target.value)}><option value="">Toutes</option>{["create","update","delete","login","login_failed"].map(a=><option key={a} value={a}>{auditActionLabel(a)}</option>)}</select></label><label>Mot-clé<input value={search} onChange={e=>setSearch(e.target.value)} maxLength={100}/></label>
          <label>Module<select value={moduleFilter} onChange={(event) => setModuleFilter(event.target.value)}><option value="">Tous</option><option value="auth">Authentification</option><option value="users">Utilisateurs</option><option value="consultation">Consultation</option><option value="cantine">Cantine</option><option value="services-rh">Services RH</option><option value="system">Système</option><option value="hospitalisation">Hospitalisation</option><option value="arret-maladie">Arrêt maladie</option><option value="conge-maternite">Congé de maternité</option></select></label>
          <label>Utilisateur<select value={userFilter} onChange={(event) => setUserFilter(event.target.value)}><option value="">Tous</option>{users.map((user) => <option key={user.user_id} value={user.user_id}>{user.username}</option>)}</select></label>
          <button type="submit">Filtrer</button>
        </form>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Date</th><th>Utilisateur</th><th>Module</th><th>Action</th><th>Détail</th><th>Voir</th></tr></thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.audit_id}>
                  <td>{formatDate(log.occurred_at)}</td>
                  <td>{log.actor_username || "Système"}</td>
                  <td>{auditModuleLabel(log.module)}</td>
                  <td>{auditActionLabel(log.action)}</td>
                  <td>
                    {auditSummary(log)}
                    {log.entity_id && !log.appointment_matricule && !auditSummary(log).includes(`#${log.entity_id}`) && (
                      <small>
                        {log.module === "consultation"
                          ? `Référence rendez-vous #${log.entity_id}`
                          : `Référence ${log.entity_type || "entité"} #${log.entity_id}`}
                      </small>
                    )}
                  </td>
                  <td><button type="button" aria-label="Voir le détail" onClick={()=>setSelectedLog(log)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button></td>
                </tr>
              ))}
              {logs.length === 0 && <tr><td colSpan="6">Aucune action enregistrée.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="admin-filters"><button disabled={!page} onClick={()=>loadLogs({...appliedFilters,page:page-1}).catch(handleError)}>Précédent</button><span>Page {page+1}</span><button disabled={!hasNext} onClick={()=>loadLogs({...appliedFilters,page:page+1}).catch(handleError)}>Suivant</button></div>
      </section>
      {selectedLog && <section className="admin-panel" aria-label="Détail de l’événement"><h2>Événement #{selectedLog.audit_id}</h2><p>{auditSummary(selectedLog)}</p><p>{formatDate(selectedLog.occurred_at)} · {selectedLog.actor_username || "Système"} · {auditModuleLabel(selectedLog.module)}</p>{selectedLog.appointment_matricule && <p><strong>Matricule :</strong> {selectedLog.appointment_matricule}<br/><strong>Date actuelle du rendez-vous :</strong> {formatDate(selectedLog.appointment_date)}</p>}<details><summary>Informations techniques</summary><p>Référence : {selectedLog.entity_id || "Non enregistrée"} · HTTP : {selectedLog.after_data?.http_status || "Non enregistré"}</p></details><button onClick={()=>setSelectedLog(null)}>Fermer</button></section>}
    </main>
  );
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date invalide" : date.toLocaleString("fr-FR");
}

function auditSummary(log) {
  const detail = auditRawSummary(log);
  if (!log.appointment_matricule) return detail;
  return detail.replace(/\s*#\d+\s*$/, "") + " — " + log.appointment_matricule;
}

function auditRawSummary(log) {
  const summary = String(log.summary || "").replace(/\s*\(?HTTP\s+\d{3}\)?\.?$/i, "").trim();
  const route = summary.match(/\/[^\s]+/)?.[0];
  if (!route) return summary;
  const parts = route.split("/").filter(Boolean);
  const entityId = /^\d+$/.test(parts[1] || "") ? parts[1] : log.entity_id;

  const absence = {"hospitalisation":"hospitalisation","arret-maladie":"arrêt maladie","conge-maternite":"congé de maternité"}[parts[0]];
  if (absence) return (log.action==="create"?"Création":log.action==="delete"?"Suppression":"Modification")+" du dossier : "+absence+(entityId?" #"+entityId:"");
  if (log.module === "consultation" && parts[0] === "rdv") {
    const operation = parts[2];
    const descriptions = {
      "validation-rh": "Traitement RH de la demande de rendez-vous",
      "o-n": "Réponse du manager sur le rendez-vous",
      "aller-ostie": "Passage du collaborateur au RH confirmé",
      retour: "Retour du rendez-vous enregistré",
      resultat: "Résultat du rendez-vous mis à jour",
    };
    const detail = log.action === "create"
      ? "Nouveau rendez-vous créé"
      : log.action === "delete"
        ? "Rendez-vous annulé"
        : descriptions[operation] || "Modification du rendez-vous";
    return entityId ? `${detail} #${entityId}` : detail;
  }

  if (log.module === "cantine" && parts[0] === "cantine") {
    if (parts[1] === "rh" && parts[2] === "rajouts" && parts[4] === "copier-valider") {
      return `Rajouts Cantine copiés et validés pour ${parts[3]}`;
    }
    if (parts[1] === "rh" && parts[2] === "actions-mail" && parts[3] === "copier") {
      return "Messages Cantine copiés pour envoi";
    }
    if (parts[1] === "rh" && parts[2] === "actions-mail" && parts[3] === "terminer") {
      return "Messages Cantine marqués comme envoyés";
    }
    if (parts[1] === "disponibles" && parts[3] === "attribuer") return "Repas Cantine attribué";
    if (parts[1] === "collaborateurs") return "Collaborateur ajouté au planning Cantine";
    if (parts[1] === "rh" && parts[3] === "lien-choix") return "Lien de choix Cantine mis à jour";
    if (parts[3] === "annuler") return "Repas Cantine libéré pour réattribution";
    if (parts[1] === "rajouts" || log.action === "create") return "Demande de rajout Cantine enregistrée";
  }
  return summary;
}

function auditModuleLabel(module) {
  if (module === "services-rh") return "Services RH";
  return ({
    consultation: "Consultation",
    cantine: "Cantine",
    auth: "Authentification",
    users: "Utilisateurs",
    system: "Système",
    hospitalisation:"Hospitalisation", "arret-maladie":"Arrêt maladie", "conge-maternite":"Congé de maternité",
  })[module] || module;
}

function auditActionLabel(action) {
  return ({
    create: "Création",
    update: "Mise à jour",
    delete: "Suppression",
    login: "Connexion",
    login_failed: "Échec de connexion",
  })[action] || action;
}

const ADMIN_CSS = `
  .admin-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px}.admin-kpis article{display:grid;gap:8px;padding:18px;border-radius:18px;background:linear-gradient(145deg,#fff,#d4eee5);box-shadow:var(--clay-raised)}.admin-kpis strong{font-size:28px}.admin-kpis span{font-size:12px}
  .admin-page { min-height:100%;box-sizing:border-box;padding:clamp(14px,2vw,28px);background:#f3f6f5;color:#17383d;font:14px 'Segoe UI',system-ui,sans-serif }
  .admin-header { margin-bottom:16px }.admin-header h1,.admin-panel h2 { margin:0;font-family:inherit }
  .admin-header h1 { font-size:clamp(24px,2.4vw,34px);font-weight:700;letter-spacing:-.025em }.admin-header p { margin:4px 0 0;color:#647975 }
  .admin-eyebrow { color:#0f6b73!important;font-size:11px;font-weight:700;letter-spacing:.1em }
  .admin-panel { margin-top:14px;padding:clamp(12px,1.5vw,20px);border:1px solid #e3ebe9;border-radius:14px;background:#fff;box-shadow:0 2px 8px rgba(15,43,51,.05) }
  .admin-section-heading { display:flex;align-items:center;justify-content:space-between;margin-bottom:12px }
  .admin-section-heading h2 { font-size:20px;font-weight:650 }.admin-section-heading p { margin:2px 0 0;color:#6b8086;font-size:12px }
  .admin-create-form { display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr));align-items:end;gap:10px;margin-bottom:16px }
  .admin-page label { display:grid;gap:4px;color:#40595f;font-size:12px;font-weight:600 }
  .admin-page input:not([type=checkbox]),.admin-page select { width:100%;min-width:0;height:38px;box-sizing:border-box;padding:0 10px;border:1px solid #cbd8d5;border-radius:8px;background:#fff;color:#17383d;font:inherit }
  .admin-page button { min-height:38px;padding:8px 14px;border:0;border-radius:8px;background:#0f6b73;color:#fff;font:inherit;font-weight:650;cursor:pointer;transition:background-color .15s ease }
  .admin-page button:hover:not(:disabled) { background:#0b565d }
  .admin-page button:disabled { opacity:.55;cursor:wait }
  .admin-table-wrap { width:100%;overflow-x:auto;border-radius:12px }
  .admin-table { width:100%;border-collapse:collapse;min-width:780px;background:#fff }
  .admin-table th,.admin-table td { padding:9px 10px;border-bottom:1px solid #e8efed;text-align:left;vertical-align:middle }
  .admin-table th { background:#f1f6f4;color:#31585a;font-size:11px;text-transform:uppercase;letter-spacing:.04em }
  .admin-table td small { display:block;color:#6b8086;font-size:11px }
  .admin-table td:last-child { white-space:normal;overflow-wrap:anywhere }
  .admin-table td input:not([type=checkbox]),.admin-table td select { height:34px }
  .admin-active { display:flex!important;grid-template-columns:auto 1fr!important;align-items:center;white-space:nowrap }
  .admin-filters { display:flex;flex-wrap:wrap;align-items:end;gap:10px;margin:0 0 12px }
  .admin-filters label { min-width:170px }
  .admin-message { margin:10px 0;padding:10px 14px;border-radius:12px;font-weight:700 }
  .admin-message.is-error { background:#fff0ee;color:#a23a32 }.admin-message.is-success { background:#e9f5ef;color:#216847 }
  @media(max-width:600px) { .admin-create-form { grid-template-columns:1fr 1fr }.admin-create-form button { grid-column:1/-1 }.admin-filters label { flex:1 1 130px } }
  @media(max-width:380px) { .admin-create-form { grid-template-columns:1fr } }
`;

