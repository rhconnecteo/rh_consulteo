import { useEffect, useState } from "react";
import Icon from "../../shared/Icon.jsx";

const API = window.location.origin;
const SESSION_EXPIRED = "Votre session a expiré. Veuillez vous reconnecter.";
const EMPTY_INFORMATION = { text: "", link: "", urgent: false };

const STYLES = `
  .rhis-overlay { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; padding: 20px; background: rgba(5, 28, 32, .68); backdrop-filter: blur(7px); }
  .rhis-dialog { display: flex; flex-direction: column; width: min(940px, 100%); max-height: min(92dvh, 900px); overflow: hidden; border: 1px solid rgba(255,255,255,.75); border-radius: 24px; background: #F5F9F8; color: #17383D; box-shadow: 0 32px 90px rgba(0,0,0,.32); animation: rhis-enter .22s ease-out both; }
  @keyframes rhis-enter { from { opacity: 0; transform: translateY(12px) scale(.99); } to { opacity: 1; transform: none; } }
  .rhis-header { display: flex; flex: 0 0 auto; align-items: flex-start; justify-content: space-between; gap: 20px; padding: 24px 28px; background: linear-gradient(120deg, #073F3D, #0B756B 72%, #119C91); color: #fff; }
  .rhis-title-wrap { display: flex; align-items: center; gap: 16px; min-width: 0; }
  .rhis-title-icon { display: grid; width: 52px; height: 52px; flex: 0 0 52px; place-items: center; border: 1px solid rgba(255,255,255,.22); border-radius: 16px; background: rgba(255,255,255,.14); color: #FBC95A; }
  .rhis-title-icon svg { width: 26px; height: 26px; }
  .rhis-eyebrow { margin: 0 0 4px; color: #C4F2E9; font-size: 11px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; }
  .rhis-header h2 { margin: 0; color: #fff; font: 800 clamp(21px, 2.4vw, 28px)/1.15 'Bricolage Grotesque', 'Segoe UI', sans-serif; }
  .rhis-header p { margin: 6px 0 0; color: rgba(255,255,255,.82); font-size: 13px; line-height: 1.45; }
  .rhis-close { display: grid; width: 42px; height: 42px; flex: 0 0 42px; place-items: center; border: 1px solid rgba(255,255,255,.3); border-radius: 13px; background: rgba(255,255,255,.1); color: #fff; cursor: pointer; transition: background .16s ease, transform .16s ease; }
  .rhis-close:hover { transform: rotate(4deg); background: rgba(255,255,255,.2); }
  .rhis-close svg { width: 20px; height: 20px; }
  .rhis-content { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(260px, .85fr); gap: 20px; min-height: 0; padding: 22px 26px 26px; overflow-y: auto; }
  .rhis-form { display: grid; align-content: start; gap: 14px; min-width: 0; }
  .rhis-field { display: grid; gap: 9px; min-width: 0; padding: 15px; border: 1px solid #DCE8E5; border-radius: 16px; background: #fff; box-shadow: 0 4px 14px rgba(14,65,66,.035); }
  .rhis-field-heading { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .rhis-field-icon { display: grid; width: 36px; height: 36px; flex: 0 0 36px; place-items: center; border-radius: 11px; background: #E5F6F2; color: #087C75; }
  .rhis-field-icon svg { width: 19px; height: 19px; }
  .rhis-field-title { display: grid; gap: 2px; min-width: 0; }
  .rhis-field-title strong { color: #17383D; font-size: 14px; }
  .rhis-field-title small { color: #6A807D; font-size: 11px; line-height: 1.4; }
  .rhis-counter { margin-left: auto; color: #6A807D; font-size: 11px; white-space: nowrap; }
  .rhis-field textarea, .rhis-field input[type="url"] { width: 100%; min-width: 0; border: 1px solid #C9DAD6; border-radius: 11px; background: #FAFCFB; color: #143B3A; font: 14px/1.5 'DM Sans', 'Segoe UI', sans-serif; transition: border-color .16s ease, box-shadow .16s ease, background .16s ease; }
  .rhis-field textarea { min-height: 142px; padding: 12px 13px; resize: vertical; }
  .rhis-field input[type="url"] { min-height: 44px; padding: 0 12px; font-size: 16px; }
  .rhis-field textarea:focus, .rhis-field input[type="url"]:focus { outline: none; border-color: #078A86; background: #fff; box-shadow: 0 0 0 3px rgba(10,186,181,.16); }
  .rhis-hint { color: #718582; font-size: 11px; line-height: 1.45; }
  .rhis-priority { display: flex; align-items: flex-start; gap: 12px; padding: 14px; border: 1px solid #F3C1BA; border-radius: 15px; background: linear-gradient(110deg, #FFF5F3, #FFF9EF); color: #7A271A; cursor: pointer; transition: border-color .16s ease, box-shadow .16s ease; }
  .rhis-priority:has(input:checked) { border-color: #E58B14; box-shadow: 0 0 0 3px rgba(229,139,20,.12); }
  .rhis-priority input { width: 20px; height: 20px; flex: 0 0 20px; margin: 1px 0 0; accent-color: #B42318; }
  .rhis-priority-icon { display: grid; width: 34px; height: 34px; flex: 0 0 34px; place-items: center; border-radius: 10px; background: #FEE4E2; color: #B42318; }
  .rhis-priority-icon svg { width: 19px; height: 19px; }
  .rhis-priority-copy { display: grid; gap: 3px; }
  .rhis-priority-copy strong { font-size: 13px; }
  .rhis-priority-copy small { color: #81564F; font-size: 11px; line-height: 1.4; }
  .rhis-actions { display: flex; justify-content: flex-end; gap: 10px; padding-top: 2px; }
  .rhis-actions button { min-height: 44px; padding: 0 17px; border: 1px solid #C9DAD6; border-radius: 11px; background: #fff; color: #315553; font: 700 13px 'DM Sans', 'Segoe UI', sans-serif; cursor: pointer; transition: transform .16s ease, box-shadow .16s ease, background .16s ease; }
  .rhis-actions button:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 5px 14px rgba(14,65,66,.1); }
  .rhis-actions .rhis-save { display: inline-flex; align-items: center; justify-content: center; gap: 8px; border-color: #075D58; background: linear-gradient(110deg, #075D58, #0B897F); color: #fff; box-shadow: 0 6px 16px rgba(7,93,88,.18); }
  .rhis-actions .rhis-save:hover:not(:disabled) { background: linear-gradient(110deg, #064A46, #08776F); }
  .rhis-actions button:disabled { opacity: .6; cursor: wait; }
  .rhis-save svg { width: 17px; height: 17px; }
  .rhis-preview { display: grid; align-content: start; gap: 12px; min-width: 0; padding: 17px; border: 1px solid #DBE9E5; border-radius: 18px; background: linear-gradient(150deg, #E9F5F1, #F6FAF8 72%, #FFF8E8); }
  .rhis-preview-heading { display: flex; align-items: center; gap: 9px; color: #315553; font-size: 12px; font-weight: 800; letter-spacing: .07em; text-transform: uppercase; }
  .rhis-preview-heading svg { color: #087C75; }
  .rhis-preview-card { display: grid; align-content: start; gap: 13px; min-height: 220px; padding: 17px; overflow: hidden; border: 1px solid #AED9CE; border-radius: 16px; background: linear-gradient(145deg, #055C5A, #0A7D74 65%, #0FA89B); color: #fff; box-shadow: 0 10px 24px rgba(5,92,90,.16); }
  .rhis-preview-card.is-urgent { border: 2px solid #F79009; background: linear-gradient(145deg, #7A271A, #B42318 65%, #D92D20); }
  .rhis-preview-label { display: flex; align-items: center; gap: 8px; color: #fff; font-size: 10px; font-weight: 800; letter-spacing: .1em; }
  .rhis-preview-label svg { color: #FBC95A; }
  .rhis-preview-badge { display: inline-flex; align-items: center; gap: 5px; width: fit-content; padding: 5px 8px; border-radius: 999px; background: #FEE4E2; color: #7A271A; font-size: 9px; font-weight: 900; letter-spacing: .04em; }
  .rhis-preview-text { max-height: 150px; margin: 0; overflow-y: auto; color: #fff; font-size: 14px; line-height: 1.55; overflow-wrap: anywhere; white-space: pre-wrap; }
  .rhis-preview-link { display: inline-flex; align-items: center; gap: 7px; width: fit-content; min-height: 36px; padding: 0 11px; border-radius: 9px; background: #FBC95A; color: #08403B; font-size: 11px; font-weight: 800; }
  .rhis-preview-note { margin: 0; color: #617A75; font-size: 11px; line-height: 1.5; }
  .rhis-message { display: flex; align-items: flex-start; gap: 9px; grid-column: 1 / -1; padding: 11px 13px; border-radius: 11px; font-size: 12px; line-height: 1.45; }
  .rhis-message svg { width: 17px; height: 17px; flex: 0 0 17px; }
  .rhis-error { border: 1px solid #F1B5AE; background: #FFF1EF; color: #8A2920; }
  .rhis-notice { border: 1px solid #A8D9C6; background: #ECF8F1; color: #176345; }
  .rhis-loading { color: #46635F; font-size: 12px; }
  .rhis-dialog button:focus-visible, .rhis-dialog a:focus-visible, .rhis-dialog input:focus-visible { outline: 3px solid #FBC95A; outline-offset: 2px; }
  @media (max-width: 760px) {
    .rhis-overlay { align-items: end; padding: 8px; }
    .rhis-dialog { width: 100%; max-height: 96dvh; border-radius: 22px 22px 14px 14px; }
    .rhis-header { padding: 18px; }
    .rhis-content { grid-template-columns: minmax(0, 1fr); gap: 14px; padding: 15px; }
    .rhis-preview-card { min-height: 150px; }
  }
  @media (max-width: 420px) {
    .rhis-title-icon { width: 42px; height: 42px; flex-basis: 42px; }
    .rhis-title-wrap { gap: 11px; }
    .rhis-header p { max-width: 30ch; }
    .rhis-actions { flex-direction: column-reverse; }
    .rhis-actions button { width: 100%; }
  }
  @media (prefers-reduced-motion: reduce) {
    .rhis-dialog, .rhis-dialog *, .rhis-dialog *::before { animation: none !important; transition: none !important; }
  }
`;

function responseError(data, fallback) {
  if (typeof data?.detail === "string") return data.detail;
  if (Array.isArray(data?.detail)) {
    return data.detail.map((item) => item.msg).filter(Boolean).join(" ");
  }
  return fallback;
}

function validateInformation(data) {
  return data
    && (data.text === null || typeof data.text === "string")
    && (data.link === null || typeof data.link === "string")
    && typeof data.urgent === "boolean";
}

export default function RhInformationSettings({ token, onClose, onLogout }) {
  const [draft, setDraft] = useState(EMPTY_INFORMATION);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);

    const loadInformation = async () => {
      try {
        const response = await fetch(`${API}/information-rh`);
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(responseError(data, `Impossible de charger l’information RH (HTTP ${response.status}).`));
        }
        if (!validateInformation(data)) {
          throw new Error("Réponse inattendue pour l’information RH.");
        }
        if (active) {
          setDraft({
            text: data.text || "",
            link: data.link || "",
            urgent: data.urgent,
          });
          setError("");
        }
      } catch (loadError) {
        if (active) setError(loadError.message || "Impossible de charger l’information RH.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadInformation();

    return () => {
      active = false;
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [onClose]);

  const saveInformation = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${API}/rh/information`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          text: draft.text.trim() || null,
          link: draft.link.trim() || null,
          urgent: draft.urgent,
        }),
      });
      const data = await response.json().catch(() => null);
      if (response.status === 401) {
        onLogout(SESSION_EXPIRED);
        throw new Error(SESSION_EXPIRED);
      }
      if (!response.ok) {
        throw new Error(responseError(data, `Enregistrement refusé (HTTP ${response.status}).`));
      }
      if (!validateInformation(data)) {
        throw new Error("Réponse inattendue après l’enregistrement de l’information RH.");
      }
      setDraft({
        text: data.text || "",
        link: data.link || "",
        urgent: data.urgent,
      });
      setNotice("Votre information RH a été enregistrée et sera affichée sur la page d’accueil.");
    } catch (saveError) {
      setError(saveError.message || "Impossible d’enregistrer l’information RH.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="rhis-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <style>{STYLES}</style>
      <section className="rhis-dialog" role="dialog" aria-modal="true" aria-labelledby="rhis-title" aria-describedby="rhis-description">
        <header className="rhis-header">
          <div className="rhis-title-wrap">
            <span className="rhis-title-icon"><Icon name="announcement" /></span>
            <div>
              <p className="rhis-eyebrow">Espace de configuration</p>
              <h2 id="rhis-title">Informations RH</h2>
              <p id="rhis-description">Préparez une annonce claire pour la page d’accueil de Consulteo.</p>
            </div>
          </div>
          <button className="rhis-close" type="button" onClick={onClose} aria-label="Fermer les paramètres d’information RH">
            <Icon name="close" />
          </button>
        </header>

        <div className="rhis-content">
          {error && <div className="rhis-message rhis-error" role="alert"><Icon name="warning" />{error}</div>}
          {notice && <div className="rhis-message rhis-notice" role="status"><Icon name="check" />{notice}</div>}

          <form className="rhis-form" onSubmit={saveInformation}>
            {loading ? (
              <p className="rhis-loading" role="status">Chargement des informations enregistrées…</p>
            ) : (
              <>
                <label className="rhis-field" htmlFor="rhis-text">
                  <span className="rhis-field-heading">
                    <span className="rhis-field-icon"><Icon name="announcement" /></span>
                    <span className="rhis-field-title">
                      <strong>Message à partager</strong>
                      <small>Rédigez une information courte et utile aux collaborateurs.</small>
                    </span>
                    <span className="rhis-counter">{draft.text.length}/3000</span>
                  </span>
                  <textarea
                    id="rhis-text"
                    maxLength={3000}
                    value={draft.text}
                    onChange={(event) => setDraft((current) => ({
                      ...current,
                      text: event.target.value,
                      urgent: event.target.value.trim() ? current.urgent : false,
                    }))}
                    placeholder="Ex. Une information importante à communiquer aux collaborateurs…"
                    disabled={saving}
                  />
                </label>

                <label className="rhis-field" htmlFor="rhis-link">
                  <span className="rhis-field-heading">
                    <span className="rhis-field-icon"><Icon name="link" /></span>
                    <span className="rhis-field-title">
                      <strong>Lien complémentaire</strong>
                      <small>Facultatif — la page cible s’ouvrira dans un nouvel onglet.</small>
                    </span>
                  </span>
                  <input
                    id="rhis-link"
                    type="url"
                    maxLength={2048}
                    value={draft.link}
                    onChange={(event) => setDraft((current) => ({ ...current, link: event.target.value }))}
                    placeholder="https://exemple.mg/information"
                    disabled={saving}
                  />
                </label>

                <label className="rhis-priority">
                  <input
                    type="checkbox"
                    checked={draft.urgent}
                    onChange={(event) => setDraft((current) => ({ ...current, urgent: event.target.checked }))}
                    disabled={saving || !draft.text.trim()}
                  />
                  <span className="rhis-priority-icon"><Icon name="warning" /></span>
                  <span className="rhis-priority-copy">
                    <strong>Marquer comme importante et urgente</strong>
                    <small>Une alerte rouge visible sera affichée sur la page d’accueil.</small>
                  </span>
                </label>
              </>
            )}

            <div className="rhis-actions">
              <button type="button" onClick={onClose}>Fermer</button>
              <button className="rhis-save" type="submit" disabled={loading || saving}>
                <Icon name="check" />
                {saving ? "Enregistrement…" : "Enregistrer l’information"}
              </button>
            </div>
          </form>

          <aside className="rhis-preview" aria-label="Aperçu de l’information RH">
            <div className="rhis-preview-heading"><Icon name="calendar" size={17} /> Aperçu sur la page d’accueil</div>
            <article className={`rhis-preview-card${draft.urgent ? " is-urgent" : ""}`}>
              <div className="rhis-preview-label">
                <Icon name="announcement" size={16} /> INFORMATION RH
              </div>
              {draft.urgent && <span className="rhis-preview-badge"><Icon name="warning" size={13} /> IMPORTANT · URGENT</span>}
              <p className="rhis-preview-text">
                {draft.text.trim() || "Votre message apparaîtra ici après sa publication."}
              </p>
              {draft.link && <span className="rhis-preview-link"><Icon name="link" size={14} /> Savoir plus</span>}
            </article>
            <p className="rhis-preview-note">L’aperçu se met à jour pendant votre rédaction. Les modifications seront visibles après enregistrement.</p>
          </aside>
        </div>
      </section>
    </div>
  );
}
