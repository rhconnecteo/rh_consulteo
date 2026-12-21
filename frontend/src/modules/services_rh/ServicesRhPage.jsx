import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Icon from "../../shared/Icon.jsx";
import usePolling from "../../shared/usePolling.js";
import "./services-rh.css";

const TYPES = {
  attestation: { label: "Demande d’attestation", team: "HRO", hint: "Précisez le type d’attestation souhaité." },
  fiche_paie: { label: "Demande de fiche de paie", team: "QVCT", hint: "Précisez le mois ou la période." },
  mvola: { label: "Fiche de modification ou changement du montant du salaire MVola", team: "HRBP", hint: "Précisez votre demande sans saisir de données bancaires sensibles." },
};
const STAFF = { hro_sanction: "attestation", qvct: "fiche_paie", hrbp: "mvola" };
const STATUS = {
  en_attente: "En attente",
  en_cours: "En cours de traitement",
  pret: "Prêt à récupérer",
  recupere: "Récupéré",
  refuse: "Refusé",
};
const PAGE_SIZE = 10;
const readPdf = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(",")[1]);
  reader.onerror = () => reject(new Error("Impossible de lire le PDF."));
  reader.readAsDataURL(file);
});
const formatDate = (value) => value ? new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "short", timeStyle: "short", timeZone: "Indian/Antananarivo",
}).format(new Date(value)) : "—";
const ref = (id) => "RH-" + String(id).padStart(5, "0");

export default function ServicesRhPage({ token, role, onLogout }) {
  const staffType = STAFF[role];
  const [tab, setTab] = useState(staffType ? "queue" : "mine");
  const [account, setAccount] = useState(null);
  const [matricule, setMatricule] = useState("");
  const [profile, setProfile] = useState(null);
  const [lookupError, setLookupError] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileLoading, setProfileLoading] = useState(true);
  const [types, setTypes] = useState([]);
  const [notes, setNotes] = useState({});
  const [mine, setMine] = useState([]);
  const [queue, setQueue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [comment, setComment] = useState("");
  const [shareComment, setShareComment] = useState(true);
  const [pdf, setPdf] = useState(null);
  const [pdfInputKey, setPdfInputKey] = useState(0);
  const refreshVersion = useRef(0);
  const operationInFlight = useRef(false);
  const treatmentRef = useRef(null);
  useEffect(() => {
    if (selectedId !== null) treatmentRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [selectedId]);

  const api = useCallback(async (path, options = {}, binary = false) => {
    const response = await fetch("/services-rh" + path, {
      ...options,
      cache: "no-store",
      headers: { Authorization: "Bearer " + token, ...options.headers },
    });
    if (response.status === 401) {
      onLogout("Votre session a expiré. Veuillez vous reconnecter.");
      throw new Error("Session expirée.");
    }
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(typeof body?.detail === "string" ? body.detail : "La requête a échoué (HTTP " + response.status + ").");
    }
    return binary ? response.blob() : response.json();
  }, [token, onLogout]);

  useEffect(() => {
    const controller = new AbortController();
    api("/profil", { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setAccount(data);
        setMatricule(data.matricule || "");
        setProfileError("");
      })
      .catch((err) => { if (!controller.signal.aborted) setProfileError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setProfileLoading(false); });
    return () => controller.abort();
  }, [api]);

  useEffect(() => {
    if (!account || !/^CN[A-Z0-9]{1,48}$/.test(matricule)) {
      setProfile(null); setLookupError(""); setLookupLoading(false);
      return;
    }
    const controller = new AbortController();
    setProfile(null); setLookupError(""); setLookupLoading(true);
    const timer = window.setTimeout(() => {
      api("/collaborateur/" + encodeURIComponent(matricule), { signal: controller.signal })
        .then((data) => { if (!controller.signal.aborted) setProfile(data); })
        .catch((err) => { if (!controller.signal.aborted) setLookupError(err.message); })
        .finally(() => { if (!controller.signal.aborted) setLookupLoading(false); });
    }, account.lie ? 0 : 450);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [account, matricule, api]);

  const validProfile = profile?.matricule === matricule ? profile : null;
  const changeMatricule = (event) => {
    setMatricule(event.target.value.toUpperCase().replace(/\s+/g, ""));
    setProfile(null); setLookupError(""); setTypes([]); setNotes({});
  };

  const refresh = useCallback(async () => {
    const version = ++refreshVersion.current;
    try {
      const [myData, queueData] = await Promise.all([
        api("/mes-demandes"),
        staffType ? api("/traitement") : Promise.resolve([]),
      ]);
      if (version !== refreshVersion.current) return;
      setMine(myData);
      setQueue(queueData);
      setSyncError("");
    } catch (err) {
      if (version === refreshVersion.current) setSyncError(err.message);
    } finally {
      if (version === refreshVersion.current) setLoading(false);
    }
  }, [api, staffType]);
  usePolling(refresh, 5000);

  const runAction = async (action, message) => {
    if (operationInFlight.current) return;
    operationInFlight.current = true;
    setBusy(true); setError(""); setNotice("");
    try {
      await action();
      setNotice(message);
      await refresh();
    } catch (err) {
      setError(err.message || "Une erreur est survenue.");
    } finally {
      setBusy(false);
      operationInFlight.current = false;
    }
  };

  const submit = (event) => {
    event.preventDefault();
    if (!validProfile || types.length === 0 || lookupLoading) return;
    void runAction(async () => {
      await api("/demandes", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matricule: validProfile.matricule, types, precisions: Object.fromEntries(types.map((type) => [type, notes[type] || ""])) }),
      });
      setTypes([]); setNotes({}); setStatusFilter(""); setSearch(""); setPage(1);
    }, "Votre demande a été transmise au service concerné.");
  };

  const updateStatus = (id, statut) => void runAction(async () => {
    await api("/demandes/" + id + "/traitement", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ statut, commentaire: comment, partager_commentaire: shareComment }),
    });
    setComment(""); setShareComment(true); setPdf(null); setPdfInputKey((n) => n + 1);
  }, "Le statut a été enregistré. Le collaborateur peut le consulter.");

  const upload = (id) => {
    if (!pdf || !pdf.name.toLowerCase().endsWith(".pdf") || pdf.size > 5 * 1024 * 1024) {
      setError("Choisissez un fichier PDF de 5 Mo maximum."); return;
    }
    void runAction(async () => {
      await api("/demandes/" + id + "/document", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pdf: await readPdf(pdf), commentaire: comment, partager_commentaire: shareComment }),
      });
      setComment(""); setShareComment(true); setPdf(null); setPdfInputKey((n) => n + 1);
    }, "Le document est disponible au téléchargement.");
  };

  const download = (id) => void runAction(async () => {
    const blob = await api("/demandes/" + id + "/document", {}, true);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = ref(id) + ".pdf";
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "Le téléchargement a été lancé.");

  const collection = (id) => {
    if (!window.confirm("Confirmez-vous avoir récupéré ce document ?")) return;
    void runAction(() => api("/demandes/" + id + "/recuperation", { method: "PATCH" }), "Récupération confirmée.");
  };

  const isQueue = staffType && tab === "queue";
  const rows = isQueue ? queue : mine;
  const filtered = useMemo(() => rows.filter((row) => {
    const needle = search.trim().toLowerCase();
    return (!statusFilter || row.statut === statusFilter)
      && (!needle || [ref(row.id), row.matricule, row.nom_prenoms, TYPES[row.type_dossier]?.label].some((value) => String(value || "").toLowerCase().includes(needle)));
  }), [rows, search, statusFilter]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const selected = rows.find((row) => row.id === selectedId);
  const open = isQueue && selected && ["en_attente", "en_cours"].includes(selected.statut);

  const switchTab = (next) => {
    setTab(next); setSearch(""); setStatusFilter(""); setPage(1); setSelectedId(null);
    setError(""); setNotice(""); setPdf(null); setPdfInputKey((n) => n + 1);
  };
  const selectRow = (row) => {
    setSelectedId(row.id); setComment(""); setShareComment(true); setPdf(null);
    setPdfInputKey((n) => n + 1); setError(""); setNotice("");
  };

  return (
    <main className="srh">
      <header className="srh-header">
        <div className="srh-title-icon"><Icon name="documents" size={29}/></div>
        <div><h1>Services RH</h1><p>Demandes de documents et suivi de leur disponibilité</p></div>
      </header>

      {staffType && <nav className="srh-tabs" aria-label="Espace Services RH">
        <button type="button" disabled={busy} className={isQueue ? "active" : ""} onClick={() => switchTab("queue")}>Demandes à traiter · {TYPES[staffType].team}</button>
        <button type="button" disabled={busy} className={!isQueue ? "active" : ""} onClick={() => switchTab("mine")}>Mes demandes</button>
      </nav>}

      {error && <div className="srh-alert srh-alert-error" role="alert">{error}</div>}
      {notice && <div className="srh-alert srh-alert-success" role="status">{notice}</div>}
      {syncError && <div className="srh-alert srh-alert-error" role="alert">Actualisation impossible : {syncError}. Nouvelle tentative automatique.</div>}

      {!isQueue && <section className="srh-card">
        <div className="srh-card-heading"><h2>Nouvelle demande</h2></div>
        {profileLoading && <p>Chargement du profil…</p>}
        {profileError && <p className="srh-alert srh-alert-error" role="alert">{profileError}</p>}
        <form onSubmit={submit}>
          <div className="srh-profile">
            <label>Matricule<input value={matricule} placeholder="Ex. CN01234" maxLength={50} autoComplete="off" autoCapitalize="characters" spellCheck={false} readOnly={Boolean(account?.lie)} disabled={busy || profileLoading || !account} onChange={changeMatricule} /></label>
            <label>Nom et prénoms<input value={validProfile?.nom_prenoms || ""} readOnly /></label>
            <label>Fonction<input value={validProfile?.fonction || ""} readOnly /></label>
          </div>
          <div className="srh-lookup-status" aria-live="polite">
            {lookupLoading ? <span>Recherche du collaborateur…</span> :
              lookupError ? <span className="srh-lookup-error">{lookupError}</span> :
              validProfile ? <span className="srh-lookup-ok"><Icon name="check" size={15}/> Collaborateur retrouvé</span> :
              account && !account.lie ? <span>Saisissez votre matricule CN pour retrouver automatiquement vos informations.</span> : null}
          </div>
          {account && !account.peut_recuperer && <p className="srh-privacy-note">Vous pouvez déposer et suivre une demande depuis ce compte. Pour télécharger un document personnel ou confirmer sa récupération, utilisez votre compte associé au matricule.</p>}
          <fieldset className="srh-fieldset" disabled={!validProfile || busy || lookupLoading}>
            <legend>Type de dossier <span>Plusieurs choix possibles</span></legend>
            <div className="srh-options">
              {Object.entries(TYPES).map(([key, type]) => {
                const checked = types.includes(key);
                return <div className={"srh-option" + (checked ? " checked" : "")} key={key}>
                  <label className="srh-choice">
                    <input type="checkbox" checked={checked} onChange={(event) => setTypes((prev) => event.target.checked ? [...prev, key] : prev.filter((item) => item !== key))}/>
                    <span><strong>{type.label}</strong><small>{type.team}</small></span>
                  </label>
                  {checked && <label className="srh-note">Précisions (facultatif)<textarea rows={2} maxLength={2000} placeholder={type.hint} value={notes[key] || ""} onChange={(event) => setNotes((prev) => ({ ...prev, [key]: event.target.value }))}/></label>}
                </div>;
              })}
            </div>
          </fieldset>
          <div className="srh-form-actions"><button className="srh-primary" disabled={busy || !validProfile || lookupLoading || !types.length} type="submit">{busy ? "Veuillez patienter…" : "Envoyer la demande"}</button></div>
        </form>
      </section>}

      <section className="srh-kpis" aria-label="Suivi des demandes">
        {[["en_attente", "En attente"], ["en_cours", "En cours"], ["pret", "Prêt à récupérer"], ["recupere", "Récupéré"]].map(([key, label]) => (
          <button type="button" key={key} className={"srh-kpi " + key + (statusFilter === key ? " active" : "")} onClick={() => { setStatusFilter(statusFilter === key ? "" : key); setPage(1); }}>
            <span>{label}</span><strong>{rows.filter((row) => row.statut === key).length}</strong>
          </button>
        ))}
      </section>

      <section className="srh-card srh-list">
        <div className="srh-card-heading">
          <div><h2>{isQueue ? TYPES[staffType].label : "Mes demandes"}</h2><p>{filtered.length} demande{filtered.length !== 1 ? "s" : ""} · Actualisation automatique</p></div>
          <div className="srh-filters">
            <label className="srh-search"><Icon name="search" size={17}/><input aria-label="Rechercher une demande" value={search} placeholder={isQueue ? "Matricule, nom, référence…" : "Rechercher…"} onChange={(e) => { setSearch(e.target.value); setPage(1); }}/></label>
            <select aria-label="Filtrer par statut" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}><option value="">Tous les statuts</option>{Object.entries(STATUS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
          </div>
        </div>
        <div className="srh-table-scroll">
          <table>
            <thead><tr><th>Référence / Date</th><th>Collaborateur</th><th>Type de dossier</th><th>Statut</th><th>Actions</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={5}>Chargement…</td></tr> : !filtered.length ? <tr><td colSpan={5} className="srh-empty">Aucune demande à afficher.</td></tr> : filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map((row) => (
                <tr key={row.id}>
                  <td><strong>{ref(row.id)}</strong><small>{formatDate(row.created_at)}</small></td>
                  <td><strong>{row.nom_prenoms}</strong><small>{row.matricule} · {row.fonction}</small></td>
                  <td>{TYPES[row.type_dossier]?.label}<small>{TYPES[row.type_dossier]?.team}</small>{row.precisions && <small className="srh-details">{row.precisions}</small>}</td>
                  <td><span className={"srh-status " + row.statut}>{STATUS[row.statut]}</span>{row.commentaire && <small className="srh-details">{row.commentaire}</small>}{row.ready_at && <small>Prêt le {formatDate(row.ready_at)}</small>}{row.collected_at && <small>Récupéré le {formatDate(row.collected_at)}</small>}</td>
                  <td><div className="srh-row-actions">
                    <button type="button" disabled={busy} className={"srh-secondary srh-comments-button" + (selectedId === row.id ? " active" : "")}
                      aria-expanded={selectedId === row.id} onClick={() => selectRow(row)}>
                      <Icon name="announcement" size={16}/>{isQueue && ["en_attente", "en_cours"].includes(row.statut) ? "Traiter / Commentaires" : "Commentaires"}
                    </button>
                    {row.document_disponible && (isQueue || row.peut_recuperer) && <button type="button" disabled={busy} className="srh-secondary" onClick={() => download(row.id)}>Télécharger</button>}
                    {!isQueue && row.peut_recuperer && row.statut === "pret" && <button type="button" disabled={busy} className="srh-secondary" onClick={() => collection(row.id)}>Confirmer la récupération</button>}
                    {!isQueue && !row.peut_recuperer && row.document_disponible && <small>PDF disponible depuis le compte personnel associé au matricule.</small>}
                    {!isQueue && row.statut === "pret" && !row.document_disponible && <small>À récupérer auprès du service {TYPES[row.type_dossier]?.team}</small>}

                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="srh-pagination"><span>Page {currentPage} / {pages}</span><button type="button" className="srh-secondary" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Précédent</button><button type="button" className="srh-secondary" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>Suivant</button></div>
      </section>

      {selected && <section ref={treatmentRef} className="srh-card srh-treatment" aria-label="Détail de la demande sélectionnée">
        <div className="srh-card-heading"><div><h2>{ref(selected.id)} · {selected.nom_prenoms}</h2><p>{selected.matricule} · {TYPES[selected.type_dossier]?.label}</p></div><button type="button" className="srh-secondary" disabled={busy} onClick={() => setSelectedId(null)}>Fermer</button></div>
        <div className="srh-detail"><span className={"srh-status " + selected.statut}>{STATUS[selected.statut]}</span><p>{selected.precisions || "Aucune précision."}</p></div>
        {open ? <>
          <label>Nouveau commentaire de traitement<textarea maxLength={2000} rows={3} value={comment} disabled={busy} onChange={(e) => setComment(e.target.value)} placeholder="Information sur le traitement ou motif du refus"/></label>
          <label className="srh-share-choice">
            <input type="checkbox" checked={shareComment} disabled={busy} onChange={(e) => setShareComment(e.target.checked)}/>
            Partager ce commentaire avec le compte qui a déposé la demande
          </label>
          <p className="srh-comment-hint">{shareComment ? "Visible par le compte demandeur, le collaborateur identifié et le service concerné. Ne saisissez pas de données salariales ou bancaires confidentielles." : "Réservé au collaborateur associé au matricule et au service concerné."}</p>
          <div className="srh-row-actions">
            <button type="button" disabled={busy} className="srh-secondary" onClick={() => updateStatus(selected.id, "en_cours")}>En cours</button>
            <button type="button" disabled={busy} className="srh-primary" onClick={() => updateStatus(selected.id, "pret")}>Prêt à récupérer sur place</button>
            <button type="button" disabled={busy || !comment.trim()} className="srh-danger" onClick={() => updateStatus(selected.id, "refuse")}>Refuser</button>
          </div>
          <div className="srh-upload"><label>Ou joindre le document PDF (5 Mo maximum)<input type="file" key={pdfInputKey} accept="application/pdf,.pdf" disabled={busy} onChange={(e) => setPdf(e.target.files?.[0] || null)}/></label>
            <button type="button" className="srh-primary" disabled={busy || !pdf} onClick={() => upload(selected.id)}>Publier le PDF et marquer prêt</button>
          </div>
        </> : null}
        <CommentsPanel key={tab + ":" + selected.id} api={api} requestId={selected.id}
          space={isQueue ? "queue" : "mine"} busy={busy}/>
      </section>}
    </main>
  );
}


function CommentsPanel({ api, requestId, space, busy }) {
  const [messages, setMessages] = useState(null);
  const [draft, setDraft] = useState("");
  const [privateMessage, setPrivateMessage] = useState(false);
  const [loadingError, setLoadingError] = useState("");
  const [sendError, setSendError] = useState("");
  const [sending, setSending] = useState(false);
  const version = useRef(0);
  const sendingRef = useRef(false);
  const logRef = useRef(null);
  const nearBottom = useRef(true);
  const path = "/demandes/" + requestId + "/commentaires?espace=" + space;

  const refreshComments = useCallback(async () => {
    const current = ++version.current;
    try {
      const data = await api(path);
      if (current !== version.current) return;
      setMessages(data);
      setLoadingError("");
    } catch (err) {
      if (current === version.current) setLoadingError(err.message || "Actualisation impossible.");
    }
  }, [api, path]);

  usePolling(refreshComments, 5000);
  useEffect(() => () => { version.current += 1; }, []);
  const count = messages?.length ?? 0;
  useEffect(() => {
    if (nearBottom.current && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [count]);

  const send = async (event) => {
    event.preventDefault();
    if (!draft.trim() || busy || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true); setSendError("");
    try {
      await api(path, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: draft.trim(), prive: space === "queue" && privateMessage }),
      });
      setDraft("");
      setPrivateMessage(false);
      nearBottom.current = true;
      await refreshComments();
    } catch (err) {
      setSendError(err.message || "Le commentaire n’a pas pu être envoyé.");
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  return <section className="srh-conversation" aria-label="Commentaires de la demande">
    <div className="srh-conversation-head">
      <span className="srh-conversation-icon"><Icon name="announcement" size={21}/></span>
      <div><h3>Commentaires</h3><p>Échanges avec le service concerné · Mise à jour automatique</p></div>
      {messages !== null && <span className="srh-conversation-count">{count} message{count === 1 ? "" : "s"}</span>}
    </div>
    {loadingError && <p role="alert" className="srh-alert srh-alert-error">{loadingError}</p>}
    <div className="srh-comment-log" ref={logRef} role="log" aria-label="Historique des commentaires"
      onScroll={(event) => {
        const el = event.currentTarget;
        nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 72;
      }}>
      {messages === null ? <p className="srh-comment-empty">{loadingError ? "Commentaires indisponibles." : "Chargement des commentaires…"}</p>
        : !count ? <p className="srh-comment-empty">Aucun commentaire pour le moment.</p>
        : messages.map((item) => {
          const author = item.author_side === "service" ? (TYPES[STAFF[item.author_role]]?.team || "Service RH") : "Collaborateur";
          return <article className={"srh-message " + (item.mine ? "own" : "")} key={item.id}>
            <div className="srh-message-meta"><strong>{item.mine ? "Vous" : author}{item.mine && item.author_side === "service" ? " · " + author : ""}</strong>
              <time dateTime={item.created_at}>{formatDate(item.created_at)}</time></div>
            <div className="srh-message-tags">
              {item.origin === "initial" && <span>Précisions de la demande</span>}
              {item.origin === "treatment" && <span>Suivi du traitement</span>}
              {item.origin === "legacy" && <span>Commentaire antérieur</span>}
              {item.visibility === "recipient" && <span className="srh-private-tag">Réservé au collaborateur identifié</span>}
            </div>
            <p>{item.message}</p>
          </article>;
        })}
    </div>
    <form className="srh-comment-composer" onSubmit={send}>
      <label>Ajouter un commentaire
        <textarea value={draft} rows={3} maxLength={2000} disabled={busy || sending}
          placeholder="Écrivez votre message…" onChange={(event) => setDraft(event.target.value)}/>
      </label>
      {space === "queue" && <label className="srh-share-choice">
        <input type="checkbox" checked={privateMessage} disabled={busy || sending} onChange={(event) => setPrivateMessage(event.target.checked)}/>
        Réserver ce message au collaborateur associé au matricule
      </label>}
      <p className="srh-comment-hint">{space === "queue" && privateMessage
        ? "Seuls le service chargé du dossier et le collaborateur identifié pourront lire ce message."
        : "Ce message sera visible par le compte demandeur, le collaborateur identifié et le service chargé du dossier. Ne communiquez pas de données salariales ou bancaires confidentielles."}</p>
      {sendError && <p className="srh-alert srh-alert-error" role="alert">{sendError}</p>}
      <div className="srh-comment-actions">
        <small>{draft.length}/2000</small>
        <button type="submit" className="srh-primary" disabled={busy || sending || !draft.trim()}>{sending ? "Envoi…" : "Envoyer le commentaire"}</button>
      </div>
    </form>
  </section>;
}
