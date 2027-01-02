import BaseImport from "./BaseImport.jsx";
import { Fragment, useCallback, useEffect, useState } from "react";
import Icon from "../../shared/Icon.jsx";
import "./administration.css";

const API = window.location.origin;
const MODULE_ICONS = {
  consultation: "stethoscope", cantine: "cantine", transport: "transport", hospitalisation: "hospital",
  "arret-maladie": "medical", "conge-maternite": "maternity",
  "sanction-rh": "scale", "services-rh": "documents", administration: "management",
};
const ROLES = [
  ["hro_sanction", "HRO – Sanctions et attestations"],
  ["qvct", "QVCT – Fiches de paie"],
  ["hrbp", "HRBP – MVola"],
  ["rh", "RH"],
  ["production", "Manager (Production)"],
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
  allowed_modules: null,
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

export default function AdminPage({ token, currentUsername, onLogout }) {
  const [users, setUsers] = useState([]);
  const [archivedUsers, setArchivedUsers] = useState([]);
  const [showArchived, setShowArchived] = useState(false);
  const [accountAction, setAccountAction] = useState(null);
  const [individualMat,setIndividualMat]=useState("");
  const [temporary,setTemporary]=useState(null);
  const [provisioning,setProvisioning]=useState(false);
  const [bulkPreview,setBulkPreview]=useState(null);
  const [bulkBusy,setBulkBusy]=useState("");
  const [bulkCredentials,setBulkCredentials]=useState([]);
  const [bulkProgress,setBulkProgress]=useState(null);
  const [bulkDownloaded,setBulkDownloaded]=useState(false);
  const provision=async(event)=>{event.preventDefault();if(provisioning||bulkBusy||busy)return;setProvisioning(true);setError("");setTemporary(null);try{const data=await requestJson("/admin/directory-accounts",token,{method:"POST",body:JSON.stringify({matricule:individualMat})});setTemporary(data);setIndividualMat("");await loadUsers();}catch(e){handleError(e)}finally{setProvisioning(false)}};
  const [logs, setLogs] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [newUser, setNewUser] = useState(emptyUser);
  const [catalog, setCatalog] = useState(null);
  const [expandedUserId, setExpandedUserId] = useState(null);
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
  const [savingUserId, setSavingUserId] = useState(null);
  const [creatingUser, setCreatingUser] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState(null);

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
      allowed_modules: user.allowed_modules ?? null,
    }])));
  }, [token]);

  const loadCatalog = useCallback(async () => {
    const data = await requestJson("/admin/modules", token);
    if (!Array.isArray(data?.modules) || !data.by_role) throw new Error("Impossible de charger les modules attribuables.");
    setCatalog(data);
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
    Promise.all([loadUsers(), loadLogs(), loadCatalog()])
      .catch((loadError) => {
        if (active) handleError(loadError);
      });
    return () => { active = false; };
  }, [handleError, loadLogs, loadUsers, loadCatalog]);

  const loadArchivedUsers = async () => {
    const data = await requestJson("/admin/users?archived=true", token);
    if (!Array.isArray(data)) throw new Error("Impossible de charger les comptes supprimés.");
    setArchivedUsers(data);
  };

  const analyzeBulkAccounts = async () => {
    if (bulkBusy || busy || provisioning) return;
    setBulkBusy("preview"); setError(""); setNotice(""); setBulkPreview(null);
    try {
      const data=await requestJson("/admin/directory-accounts/bulk-preview",token,{cache:"no-store"});
      setBulkPreview(data);
    } catch(e){handleError(e)}
    finally {setBulkBusy("");}
  };

  const createBulkAccounts = async () => {
    if (bulkBusy || busy || provisioning || !bulkPreview?.matricules?.length) return;
    if (!window.confirm(`Créer ${bulkPreview.a_creer} comptes individuels depuis la Base ? Les comptes existants ne seront pas modifiés.`)) return;
    const candidates=bulkPreview.matricules;
    let processed=0, created=0, skipped=0;
    setBulkBusy("create"); setBusy(true); setError(""); setNotice("");
    setBulkProgress({processed:0,total:candidates.length,created:0,skipped:0});
    try {
      for(let i=0;i<candidates.length;i+=20){
        const batch=candidates.slice(i,i+20);
        const result=await requestJson("/admin/directory-accounts/bulk",token,{
          method:"POST",cache:"no-store",body:JSON.stringify({matricules:batch})
        });
        if(!Array.isArray(result?.created)||!Array.isArray(result?.skipped)) throw new Error("Réponse de création inattendue.");
        if(result.created.length){
          setBulkCredentials(previous=>[...previous,...result.created]);
          setBulkDownloaded(false);
        }
        created+=result.created.length; skipped+=result.skipped.length; processed+=batch.length;
        setBulkProgress({processed,total:candidates.length,created,skipped});
      }
      setNotice(`${created} compte(s) créé(s), ${skipped} ignoré(s). Téléchargez les mots de passe provisoires.`);
    }catch(e){
      handleError(e);
      if(e.status!==401) setError(`Création interrompue après ${processed} / ${candidates.length} matricules traités. Téléchargez les accès déjà reçus puis relancez l’analyse. En cas de réponse perdue, vérifiez les comptes créés et réinitialisez leur mot de passe si nécessaire. ${e.message||""}`);
    }finally{
      setBulkPreview(null);
      try{await loadUsers();await loadLogs(appliedFilters);}catch(e){handleError(e)}
      setBulkBusy("");setBusy(false);
    }
  };

  const downloadBulkCredentials = () => {
    if (!bulkCredentials.length) return;
    const cell=(value)=>{
      let v=String(value??"");
      if (/^[\s]*[=+\-@]|^[\t\r\n]/.test(v)) v="'"+v;
      return '"'+v.replaceAll('"','""')+'"';
    };
    const rows=[["Matricule","Nom et prénoms","Fonction","Niveau","Rôle","Mot de passe provisoire"],
      ...bulkCredentials.map(u=>[u.matricule,u.nom_prenoms,u.fonction,u.niveau,u.role,u.temporary_password])];
    const blob=new Blob(["\uFEFF"+rows.map(row=>row.map(cell).join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url;a.download="Consulteo_comptes_provisoires.csv";
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    setBulkDownloaded(true);
  };

  const toggleArchived = async () => {
    if (showArchived) { setShowArchived(false); return; }
    if (busy) return;
    setBusy(true); setError("");
    try { await loadArchivedUsers(); setShowArchived(true); }
    catch (e) { handleError(e); }
    finally { setBusy(false); }
  };

  const changeAccountArchive = async (user, restore = false) => {
    if (busy) return;
    if (!window.confirm(restore
      ? `Restaurer le compte ${user.username} ? Il restera inactif jusqu’à sa réactivation par RH.`
      : `Supprimer le compte ${user.username} ? Son accès sera coupé immédiatement. Les historiques RH seront conservés.`)) return;
    setBusy(true); setAccountAction(user.user_id); setError(""); setNotice("");
    try {
      await requestJson(`/admin/users/${user.user_id}${restore ? "/restore" : ""}`, token, {method: restore ? "POST" : "DELETE"});
      if (!restore) setExpandedUserId(null);
      await loadUsers();
      if (showArchived) await loadArchivedUsers();
      await loadLogs(appliedFilters);
      setNotice(restore ? "Compte restauré. Il reste inactif jusqu’à sa réactivation." : "Compte supprimé. Les historiques sont conservés.");
    } catch (e) { handleError(e); }
    finally { setAccountAction(null); setBusy(false); }
  };

  const createUser = async (event) => {
    event.preventDefault();
    if (busy || !catalog) return;
    setBusy(true);
    setCreatingUser(true);
    setSaveFeedback(null);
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
      setCreatingUser(false);
      setBusy(false);
    }
  };

  const synchronizeRole = async (user) => {
    if (busy) return;
    setBusy(true); setSavingUserId(user.user_id); setError(""); setNotice("");
    try {
      const result=await requestJson(`/admin/users/${user.user_id}/sync-directory-role`,token,{method:"POST"});
      await loadUsers();
      setNotice(`Rôle synchronisé depuis la Base : ${ROLES.find(([code])=>code===result.role_code)?.[1] || result.role_code}.`);
    } catch (requestError) {
      handleError(requestError);
    } finally { setBusy(false); setSavingUserId(null); }
  };

  const saveUser = async (user) => {
    const draft = drafts[user.user_id];
    if (!draft || busy || !catalog) return;
    setBusy(true);
    setSavingUserId(user.user_id);
    setSaveFeedback(null);
    setError("");
    setNotice("");
    try {
      const payload = {};
      if (!user.directory_managed && draft.role_code !== user.role_code) payload.role_code = draft.role_code;
      if (draft.is_active !== user.is_active) payload.is_active = draft.is_active;
      if (JSON.stringify(draft.allowed_modules ?? null) !== JSON.stringify(user.allowed_modules ?? null)) {
        payload.allowed_modules = draft.allowed_modules ?? null;
      }
      if (draft.new_password) payload.new_password = draft.new_password;
      if (!Object.keys(payload).length) {
        setNotice("Aucune modification à enregistrer.");
        setSaveFeedback({userId:user.user_id,status:"unchanged"});
        return;
      }
      await requestJson(`/admin/users/${user.user_id}`, token, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setSaveFeedback({userId:user.user_id,status:"saved"});
      await loadUsers();
      await loadLogs({ module: "users" });
      setNotice(`Le compte ${user.username} a été mis à jour.`);
    } catch (requestError) {
      handleError(requestError);
      setSaveFeedback(current=>current?.status==="saved"?current:{userId:user.user_id,status:"error"});
    } finally {
      setSavingUserId(null);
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
    if (busy) return;
    setSaveFeedback(current=>current?.userId===userId?null:current);
    setDrafts((current) => {
      const draft = { ...current[userId], [field]: value };
      if (field === "role_code" && draft.allowed_modules !== null) {
        draft.allowed_modules = intersectModules(catalog, value, draft.allowed_modules);
      }
      return { ...current, [userId]: draft };
    });
  };

  return (
    <main className="admin-page">
      <BaseImport token={token} onLogout={onLogout} onImported={async()=>{setBulkPreview(null);await loadUsers();}}/>
      <section style={{padding:18,borderRadius:16,background:"#f2faf6",border:"1px solid #cde5d9",display:"grid",gap:12}}><h2>Compte individuel depuis la Base</h2><form onSubmit={provision} style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"center"}}><label>Matricule <input required value={individualMat} onChange={e=>setIndividualMat(e.target.value)} placeholder="CNXXXXX"/></label><button type="submit" disabled={provisioning || !!bulkBusy || busy}>{provisioning?"Création…":"Créer le compte individuel"}</button></form>{temporary&&<div role="status" style={{padding:12,background:"#fff",borderRadius:10}}><strong>{temporary.nom_prenoms} · {temporary.matricule}</strong><p>Fonction : {temporary.fonction} · Niveau Base : {temporary.niveau || "Non renseigné"} · Rôle : {temporary.role==="production"?"Manager":temporary.role}</p><p>Mot de passe provisoire à remettre en privé : <code style={{fontSize:16,userSelect:"all"}}>{temporary.temporary_password}</code></p><p>Changement obligatoire à la première connexion. Cette valeur ne sera plus affichée après fermeture.</p><button type="button" onClick={()=>setTemporary(null)}>Masquer</button></div>}</section>

      <section className="admin-panel" style={{borderColor:"#cde5d9"}}>
        <div className="admin-section-heading">
          <div className="admin-section-title"><span className="admin-section-icon"><Icon name="management" size={20}/></span><div><h2>Création collective depuis la Base</h2><p>Créer automatiquement les comptes manquants à partir de public.base.</p></div></div>
          <button type="button" className="admin-primary" disabled={!!bulkBusy || busy || provisioning} onClick={analyzeBulkAccounts} aria-busy={bulkBusy==="preview"}>
            {bulkBusy==="preview"?<><AdminSpinner/> Analyse en cours…</>:<><Icon name="search" size={18}/> Analyser la Base</>}
          </button>
        </div>
        {bulkPreview&&<div style={{display:"grid",gap:12}}>
          <div style={{display:"flex",gap:12,flexWrap:"wrap"}}>
            {[[ "Collaborateurs Base",bulkPreview.total],["Comptes à créer",bulkPreview.a_creer],["Déjà existants",bulkPreview.existants],["Supprimés / archivés",bulkPreview.archives],["Lignes à vérifier",bulkPreview.invalides]].map(([label,value])=><div key={label} style={{flex:"1 1 120px",padding:12,background:"#f2faf6",borderRadius:10}}><small>{label}</small><div style={{fontSize:22,fontWeight:700}}>{value}</div></div>)}
          </div>
          <p>Les comptes existants, inactifs et archivés ne seront pas modifiés. Les lignes sans matricule, fonction ou niveau valide, ou avec des matricules en double, sont ignorées.</p>
          <div><button type="button" className="admin-primary" disabled={!bulkPreview.a_creer || !!bulkBusy || busy || provisioning} onClick={createBulkAccounts} aria-busy={bulkBusy==="create"}>
            {bulkBusy==="create"?<><AdminSpinner/> Création en cours…</>:`Créer les ${bulkPreview.a_creer} comptes manquants`}
          </button></div>
        </div>}
        {bulkProgress&&<div role="status" style={{marginTop:12,display:"grid",gap:6}}>
          <strong>{bulkProgress.processed} / {bulkProgress.total} matricules traités</strong>
          <progress style={{width:"100%"}} value={bulkProgress.processed} max={bulkProgress.total}/>
          <small>{bulkProgress.created} créé(s) · {bulkProgress.skipped} ignoré(s)</small>
        </div>}
        {bulkCredentials.length>0&&<div style={{marginTop:12,padding:14,border:"1px solid #cde5d9",borderRadius:12,background:"#f2faf6",display:"grid",gap:8}}>
          <strong>{bulkCredentials.length} mot(s) de passe provisoire(s) à distribuer individuellement</strong>
          <p>Fichier confidentiel RH. Téléchargez-le avant de quitter cette page ; les mots de passe ne sont pas récupérables depuis la base. Le changement à la première connexion est obligatoire.</p>
          <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
            <button className="admin-primary" type="button" onClick={downloadBulkCredentials}><Icon name="documents" size={18}/> Télécharger les accès (CSV)</button>
            <button className="admin-module-trigger" type="button" disabled={!!bulkBusy} onClick={()=>{if(window.confirm(bulkDownloaded?"Effacer la liste affichée des accès provisoires ?":"Les accès n’ont pas été téléchargés. Effacer quand même la liste ?")){setBulkCredentials([]);setBulkDownloaded(false);}}}>Effacer la liste</button>
          </div>
        </div>}
      </section>

      <header className="admin-header">
        <div className="admin-heading-icon"><Icon name="management" size={30}/></div>
        <div className="admin-title">
          <h1>Administration</h1>
          <p>Gérez les comptes, les accès et l’historique des actions.</p>
        </div>
      </header>

      {error && <p className="admin-message is-error" role="alert"><Icon name="warning" size={19}/>{error}</p>}
      {notice && <p className="admin-message is-success" role="status"><Icon name="check" size={19}/>{notice}</p>}

      <div className="admin-kpis">
        {[
          ["Comptes", users.length, "management", "indigo"],
          ["Actifs", users.filter(u => u.is_active).length, "check", "mint"],
          ["Inactifs", users.filter(u => !u.is_active).length, "close", "peach"],
          ["Comptes RH", users.filter(u => u.role_code === "rh").length, "settings", "lilac"],
        ].map(([label, value, icon, tone]) => (
          <article key={label} data-tone={tone}>
            <div className="admin-kpi-text"><span>{label}</span><strong>{value}</strong></div>
            <span className="admin-kpi-icon"><Icon name={icon} size={25}/></span>
          </article>
        ))}
      </div>
      <section className="admin-panel admin-create-panel">
        <div className="admin-section-heading">
          <div className="admin-section-title"><span className="admin-section-icon"><Icon name="medical" size={20}/></span><h2>Créer un compte</h2></div>
        </div>
        <form className="admin-create-form" onSubmit={createUser}>
          <label>Nom d’utilisateur<input required minLength={2} maxLength={80} autoComplete="off" value={newUser.username} onChange={(event) => setNewUser({ ...newUser, username: event.target.value })} /></label>
          <label>Mot de passe temporaire<input required type="password" minLength={12} maxLength={256} autoComplete="new-password" value={newUser.password} onChange={(event) => setNewUser({ ...newUser, password: event.target.value })} /></label>
          <label>Matricule<input maxLength={50} value={newUser.employee_number} onChange={(event) => setNewUser({ ...newUser, employee_number: event.target.value })} /></label>
          <label>Prénom<input maxLength={100} value={newUser.first_name} onChange={(event) => setNewUser({ ...newUser, first_name: event.target.value })} /></label>
          <label>Nom<input maxLength={100} value={newUser.last_name} onChange={(event) => setNewUser({ ...newUser, last_name: event.target.value })} /></label>
          <label>Courriel<input type="email" maxLength={255} value={newUser.email} onChange={(event) => setNewUser({ ...newUser, email: event.target.value })} /></label>
          <label>Rôle<select value={newUser.role_code} onChange={(event) => {
            const next = event.target.value;
            setNewUser({ ...newUser, role_code: next,
              allowed_modules: newUser.allowed_modules === null ? null : intersectModules(catalog, next, newUser.allowed_modules) });
          }}>{ROLES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label>
          <ModuleSelection catalog={catalog} role={newUser.role_code} value={newUser.allowed_modules}
            disabled={busy} onChange={(value) => setNewUser((current) => ({ ...current, allowed_modules: value }))} />
          <div className="admin-create-actions"><button className="admin-primary" type="submit" disabled={busy || !catalog} aria-busy={creatingUser}>{creatingUser?<><AdminSpinner/> Création…</>:<><Icon name="check" size={18}/> Créer le compte</>}</button></div>
        </form>
      </section>

      <section className="admin-panel admin-users-panel">
        <div className="admin-section-heading admin-users-heading">
          <div className="admin-section-title"><span className="admin-section-icon"><Icon name="management" size={20}/></span><div><h2>Utilisateurs</h2><p>{users.length} compte(s)</p></div></div>
          <label className="admin-search"><span>Rechercher un compte</span><span className="admin-search-field"><Icon name="search" size={18}/><input value={userSearch} onChange={e=>setUserSearch(e.target.value)} placeholder="Nom, matricule, identifiant"/></span></label>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Compte</th><th>Matricule</th><th>Rôle</th><th>État</th><th>Modules attribués</th><th>Nouveau mot de passe</th><th /></tr></thead>
            <tbody>
              {users.filter(u=>[u.username,u.employee_number,u.first_name,u.last_name,u.email].join(" ").toLowerCase().includes(userSearch.toLowerCase())).map((user) => {
                const draft = drafts[user.user_id] || {};
                const draftRole = draft.role_code || user.role_code;
                const count = selectedModules(catalog, draftRole, draft.allowed_modules ?? null).length;
                const editingModules = expandedUserId === user.user_id;
                const isSelf = currentUsername === user.username;
                const saving = savingUserId === user.user_id;
                const saveState = saveFeedback?.userId === user.user_id ? saveFeedback.status : null;
                return (
                  <Fragment key={user.user_id}>
                  <tr>
                    <td><div className="admin-account"><span className="admin-avatar" data-role={user.role_code}>{String(user.username || "?").slice(0, 2).toUpperCase()}</span><div><strong>{user.username}</strong><small>{[user.first_name, user.last_name].filter(Boolean).join(" ") || user.email || "—"}</small></div></div></td>
                    <td>{user.employee_number || "—"}</td>
                    <td>{user.directory_managed ? <div style={{display:"grid",gap:5}}>
                      <strong>{user.directory_role_status==="invalid"?"Rôle à vérifier":ROLES.find(([code])=>code===user.role_code)?.[1] || user.role_code}</strong>
                      <small>Niveau Base : {user.directory_level || "Non renseigné / non unique"}</small>
                      {user.directory_role_status==="different"&&<small style={{color:"#a65d12"}}>Rôle enregistré différent du référentiel</small>}
                      <button type="button" className="admin-module-trigger" disabled={busy || user.directory_role_status==="invalid"} onClick={()=>synchronizeRole(user)}>
                        {saving?"Synchronisation…":"Synchroniser le rôle"}
                      </button></div> : <select className="admin-role-select" data-role={draftRole} value={draftRole} disabled={isSelf || busy || !catalog} onChange={(event) => changeDraft(user.user_id, "role_code", event.target.value)}>{ROLES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select>}</td>
                    <td><label className="admin-active" data-active={draft.is_active ?? user.is_active}><input type="checkbox" disabled={busy || isSelf} checked={draft.is_active ?? user.is_active} onChange={(event) => changeDraft(user.user_id, "is_active", event.target.checked)} /> {draft.is_active ?? user.is_active ? "Actif" : "Inactif"}</label></td>
                    <td><button type="button" className="admin-module-trigger" disabled={busy || !catalog}
                      aria-expanded={editingModules} aria-label={`Configurer les modules de ${user.username}`}
                      onClick={() => setExpandedUserId(editingModules ? null : user.user_id)}>
                      <Icon name="documents" size={16}/>{catalog ? `${count} module${count === 1 ? "" : "s"}` : "Chargement…"}
                    </button><small>{draft.allowed_modules == null ? "Selon le rôle" : "Personnalisé"}</small></td>
                    <td><input aria-label={`Nouveau mot de passe pour ${user.username}`} type="password" minLength={12} autoComplete="new-password" disabled={busy} placeholder="12 caractères min." value={draft.new_password || ""} onChange={(event) => changeDraft(user.user_id, "new_password", event.target.value)} /></td>
                    <td><div style={{display:"grid",gap:6}}>
                      <AdminSaveButton saving={saving} status={saveState} disabled={busy || !catalog} onClick={() => saveUser(user)}/>
                      <button type="button" className="admin-module-trigger" style={{color:"#a52838",borderColor:"#edc5ca",background:"#fff1f2"}}
                        disabled={busy || isSelf} title={isSelf?"Vous ne pouvez pas supprimer votre compte":undefined}
                        aria-label={`Supprimer le compte ${user.username}`} aria-busy={accountAction===user.user_id} onClick={()=>changeAccountArchive(user)}>
                        {accountAction===user.user_id?<><AdminSpinner/> Suppression…</>:<><Icon name="close" size={16}/> Supprimer</>}
                      </button></div></td>
                  </tr>
                  {editingModules && <tr className="admin-module-row"><td colSpan={7}>
                    <div className="admin-module-detail">
                      <strong>Sidebar de {user.username}</strong>
                      <ModuleSelection catalog={catalog} role={draftRole} value={draft.allowed_modules ?? null}
                        disabled={busy} protectAdmin={isSelf}
                        onChange={(value) => changeDraft(user.user_id, "allowed_modules", value)} />
                      <div className="admin-module-actions">
                        <button type="button" className="admin-module-trigger" disabled={busy}
                          onClick={() => setExpandedUserId(null)}>Fermer</button>
                        <AdminSaveButton saving={saving} status={saveState} disabled={busy || !catalog} onClick={() => saveUser(user)} detail/>
                      </div>
                    </div>
                  </td></tr>}
                  </Fragment>
                );
              })}
              {users.length === 0 && <tr><td colSpan="7">Aucun utilisateur trouvé.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="admin-panel">
        <div className="admin-section-heading">
          <div className="admin-section-title"><span className="admin-section-icon"><Icon name="management" size={20}/></span><div><h2>Comptes supprimés</h2><p>Restaurer un compte sans réactiver son accès.</p></div></div>
          <button className="admin-module-trigger" type="button" disabled={busy} aria-expanded={showArchived} onClick={toggleArchived}>
            {showArchived ? "Masquer" : "Afficher les comptes supprimés"}
          </button>
        </div>
        {showArchived && <div className="admin-table-wrap"><table className="admin-table">
          <thead><tr><th>Compte</th><th>Matricule</th><th>Supprimé le</th><th>Action</th></tr></thead>
          <tbody>{archivedUsers.length===0?<tr><td colSpan={4}>Aucun compte supprimé.</td></tr>:archivedUsers.map(user=><tr key={user.user_id}>
            <td><strong>{user.username}</strong><small>{[user.first_name,user.last_name].filter(Boolean).join(" ")}</small></td>
            <td>{user.employee_number || "—"}</td><td>{user.deleted_at ? new Date(user.deleted_at).toLocaleString("fr-FR",{timeZone:"Indian/Antananarivo"}) : "—"}</td>
            <td><button type="button" className="admin-module-trigger" disabled={busy} aria-busy={accountAction===user.user_id} onClick={()=>changeAccountArchive(user,true)}>
              {accountAction===user.user_id?<><AdminSpinner/> Restauration…</>:"Restaurer"}
            </button></td>
          </tr>)}</tbody>
        </table></div>}
      </section>

      <section className="admin-panel admin-history-panel">
        <div className="admin-section-heading">
          <div className="admin-section-title"><span className="admin-section-icon"><Icon name="calendar" size={20}/></span><div><h2>Historique des actions</h2><p>{logs.length} événements sur cette page</p></div></div>
        </div>
        <form className="admin-filters" onSubmit={filterLogs}>
          <label>Du<input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>Au<input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label><label>Action<select value={action} onChange={e=>setAction(e.target.value)}><option value="">Toutes</option>{["create","update","delete","login","login_failed"].map(a=><option key={a} value={a}>{auditActionLabel(a)}</option>)}</select></label><label>Mot-clé<input value={search} onChange={e=>setSearch(e.target.value)} maxLength={100}/></label>
          <label>Module<select value={moduleFilter} onChange={(event) => setModuleFilter(event.target.value)}><option value="">Tous</option><option value="auth">Authentification</option><option value="users">Utilisateurs</option><option value="consultation">Consultation</option><option value="cantine">Cantine</option><option value="transport">Transport</option><option value="services-rh">Services RH</option><option value="system">Système</option><option value="hospitalisation">Hospitalisation</option><option value="arret-maladie">Arrêt maladie</option><option value="conge-maternite">Congé de maternité</option></select></label>
          <label>Utilisateur<select value={userFilter} onChange={(event) => setUserFilter(event.target.value)}><option value="">Tous</option>{users.map((user) => <option key={user.user_id} value={user.user_id}>{user.username}</option>)}</select></label>
          <button className="admin-filter-button" type="submit"><Icon name="search" size={16}/> Filtrer</button>
        </form>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Date</th><th>Utilisateur</th><th>Module</th><th>Action</th><th>Détail</th><th>Voir</th></tr></thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.audit_id}>
                  <td>{formatDate(log.occurred_at)}</td>
                  <td>{log.actor_username || "Système"}</td>
                  <td><span className="admin-audit-module" data-module={log.module}>{auditModuleLabel(log.module)}</span></td>
                  <td><span className="admin-action-badge" data-action={log.action}>{auditActionLabel(log.action)}</span></td>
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
                  <td><button className="admin-view" type="button" aria-label="Voir le détail" onClick={()=>setSelectedLog(log)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button></td>
                </tr>
              ))}
              {logs.length === 0 && <tr><td colSpan="6">Aucune action enregistrée.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="admin-pagination"><button disabled={!page} onClick={()=>loadLogs({...appliedFilters,page:page-1}).catch(handleError)}>Précédent</button><span>Page {page+1}</span><button disabled={!hasNext} onClick={()=>loadLogs({...appliedFilters,page:page+1}).catch(handleError)}>Suivant</button></div>
      </section>
      {selectedLog && <section className="admin-panel admin-event-panel" aria-label="Détail de l’événement"><h2>Événement #{selectedLog.audit_id}</h2><p>{auditSummary(selectedLog)}</p><p>{formatDate(selectedLog.occurred_at)} · {selectedLog.actor_username || "Système"} · {auditModuleLabel(selectedLog.module)}</p>{selectedLog.appointment_matricule && <p><strong>Matricule :</strong> {selectedLog.appointment_matricule}<br/><strong>Date actuelle du rendez-vous :</strong> {formatDate(selectedLog.appointment_date)}</p>}<details><summary>Informations techniques</summary><p>Référence : {selectedLog.entity_id || "Non enregistrée"} · HTTP : {selectedLog.after_data?.http_status || "Non enregistré"}</p></details><button onClick={()=>setSelectedLog(null)}>Fermer</button></section>}
    </main>
  );
}

function AdminSpinner() {
  return <span className="admin-button-spinner" aria-hidden="true"/>;
}

function AdminSaveButton({ saving, status, disabled, onClick, detail=false }) {
  const label = saving ? "Enregistrement…" : status==="saved" ? "Enregistré" :
    status==="unchanged" ? "Aucun changement" : status==="error" ? "Réessayer" :
    detail ? "Enregistrer le compte" : "Enregistrer";
  return <button className="admin-save" type="button" disabled={disabled} aria-busy={saving}
    data-save-state={saving?"saving":status||"idle"} onClick={onClick}>
    {saving?<AdminSpinner/>:<Icon name={status==="error"?"warning":"check"} size={16}/>}
    <span aria-live="polite">{label}</span>
  </button>;
}

function intersectModules(catalog, role, assignment) {
  const allowed = catalog?.by_role?.[role] || [];
  return allowed.filter((id) => Array.isArray(assignment) && assignment.includes(id));
}

function selectedModules(catalog, role, assignment) {
  return assignment === null ? (catalog?.by_role?.[role] || []) : intersectModules(catalog, role, assignment);
}

function ModuleSelection({ catalog, role, value, onChange, disabled, protectAdmin = false }) {
  if (!catalog) return <p className="admin-modules-loading">Chargement des modules attribuables…</p>;
  const allowed = catalog.by_role[role] || [];
  const selected = selectedModules(catalog, role, value);
  const toggle = (id, checked) => {
    const next = checked ? [...selected, id] : selected.filter((item) => item !== id);
    onChange(intersectModules(catalog, role, next));
  };

  return (
    <fieldset className="admin-modules-editor" disabled={disabled}>
      <legend>Modules de la sidebar</legend>
      <div className="admin-modules-top">
        <span className="admin-module-count">{selected.length} / {allowed.length} autorisés · {value === null ? "Par défaut" : "Personnalisé"}</span>
        <button type="button" className="admin-module-trigger" disabled={disabled || value === null}
          onClick={() => onChange(null)}>Rétablir les accès du rôle</button>
      </div>
      <div className="admin-module-grid">
        {catalog.modules.map((item) => {
          const compatible = allowed.includes(item.id);
          const checked = selected.includes(item.id);
          const locked = protectAdmin && item.id === "administration";
          return <label key={item.id} data-module={item.id} className={`admin-module-item${!compatible ? " unavailable" : ""}${checked ? " selected" : ""}`}>
            <span className="admin-module-item-top">
              <span className="admin-module-icon"><Icon name={MODULE_ICONS[item.id] || "documents"} size={21}/></span>
              <input type="checkbox" checked={checked} disabled={!compatible || locked}
                onChange={(event) => toggle(item.id, event.target.checked)} />
            </span>
            <span className="admin-module-label">{item.label}{!compatible ? <small>Non autorisé</small> : locked ? <small>Accès protégé</small> : null}</span>
          </label>;
        })}
      </div>
      {selected.length === 0 && <p className="admin-module-warning">Aucun module sélectionné : l’utilisateur pourra se connecter mais n’aura accès à aucun module.</p>}
      <p className="admin-module-hint">Les modules incompatibles sont désactivés. Le rôle conserve ses droits d’action.</p>
    </fieldset>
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
    transport: "Transport",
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
