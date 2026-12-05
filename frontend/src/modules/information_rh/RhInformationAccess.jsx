import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import useNotificationSound from "../../shared/useNotificationSound.jsx";

const API = window.location.origin;

const escapeHtml = (value) => String(value || "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[character]));

const getTextDocument = (text, link) => `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
      body { margin: 0; padding: 28px; color: #17383d; background: #f7fbfa; font: 16px/1.7 "Segoe UI", sans-serif; }
      main { max-width: 760px; margin: 0 auto; padding: 24px; border: 1px solid #dcebe7; border-radius: 16px; background: #fff; }
      h1 { margin: 0 0 16px; color: #087c78; font-size: 22px; }
      p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
      .link { margin-top: 24px; }
      .link a { display: inline-flex; min-height: 44px; align-items: center; padding: 0 16px; border-radius: 10px; background: #087c78; color: #fff; font-weight: 700; text-decoration: none; }
    </style>
  </head>
  <body>
    <main>
      <h1>Information RH</h1>
      <p>${escapeHtml(text)}</p>
      ${link ? `<p class="link"><a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">Savoir plus</a></p>` : ""}
    </main>
  </body>
</html>`;

const STYLES = `
.rhi-access {display:grid;grid-template-columns:58px minmax(0,1fr) auto;align-items:center;gap:16px;padding:16px;margin-block:12px;border:1px solid #fff;border-radius:22px;background:linear-gradient(145deg,#fff,#e2f1ed);box-shadow:var(--clay-raised,5px 7px 16px #254e5920);color:#193b46;}
.rhi-access.is-urgent {background:linear-gradient(145deg,#fff,#fce9e4);}
.rhi-access-copy {display:grid;min-width:0;gap:4px;}
.rhi-access-eyebrow {font-size:9px;font-weight:800;letter-spacing:.12em;color:#527b78;}
.rhi-access-heading {display:flex;align-items:center;flex-wrap:wrap;gap:9px;font-size:17px;font-weight:800;color:#193b46;}
.rhi-access-icon {display:grid;place-items:center;width:58px;height:58px;border-radius:19px;background:linear-gradient(145deg,#36b6a3,#08766f);color:#fff;box-shadow:var(--clay-action-shadow,3px 4px 9px #254e5933);}
.rhi-access-icon svg {width:30px;height:30px;filter:drop-shadow(1px 2px 1px #075b5555);}
.rhi-access.is-urgent .rhi-access-icon {background:linear-gradient(145deg,#e77864,#ac302b);}

/* Attention cue stays inside the icon's layout footprint. */
.rhi-access-icon {position:relative;isolation:isolate;}
.rhi-access.is-live .rhi-access-icon {animation:rhi-megaphone-bounce 4s ease-in-out infinite;}
.rhi-access.is-live .rhi-access-icon svg {animation:rhi-megaphone-wag 4s ease-in-out infinite;transform-origin:45% 65%;}
.rhi-access.is-live .rhi-access-icon::before,.rhi-access.is-live .rhi-access-icon::after {content:"";position:absolute;inset:0;border:2px solid #14958a;border-radius:inherit;pointer-events:none;z-index:-1;animation:rhi-megaphone-wave 4s ease-out infinite;}
.rhi-access.is-live .rhi-access-icon::after {animation-delay:.35s;}
.rhi-access.is-urgent .rhi-access-icon::before,.rhi-access.is-urgent .rhi-access-icon::after {border-color:#ac302b;}
@keyframes rhi-megaphone-bounce {0%,44%,100%{transform:translateY(0) scale(1)} 8%,24%{transform:translateY(-5px) scale(1.07)} 16%,32%{transform:translateY(1px) scale(.96)}}
@keyframes rhi-megaphone-wag {0%,44%,100%{transform:rotate(0)} 8%,24%{transform:rotate(-20deg) scale(1.12)} 16%,32%{transform:rotate(18deg) scale(1.12)}}
@keyframes rhi-megaphone-wave {0%{transform:scale(1);opacity:0} 5%{opacity:.75} 40%,100%{transform:scale(1.42);opacity:0}}
@media(prefers-reduced-motion:reduce){.rhi-access.is-live .rhi-access-icon,.rhi-access.is-live .rhi-access-icon svg,.rhi-access.is-live .rhi-access-icon::before,.rhi-access.is-live .rhi-access-icon::after{animation:none;}}

.rhi-access-label {margin:0;color:#526b76;font-size:12px;line-height:1.5;overflow-wrap:anywhere;}
.rhi-access-notice,.rhi-access-badge {display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:999px;background:#fce4d5;color:#98481e;font-size:10px;font-weight:800;white-space:nowrap;}
.rhi-access-badge {background:#fbd9d6;color:#a5221a;}
.rhi-access-notice::before,.rhi-access-badge::before {content:"";width:6px;height:6px;border-radius:50%;background:currentColor;}
.rhi-access-action {display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:40px;padding:0 16px;border:0;border-radius:13px;background:var(--clay-action,linear-gradient(145deg,#14958a,#08665f));color:white;cursor:pointer;font:inherit;font-size:12px;font-weight:750;box-shadow:var(--clay-action-shadow,3px 4px 9px #254e5933);transition:filter .15s ease;}
.rhi-access-action:hover {filter:brightness(1.07);}
.rhi-access-action:focus-visible,.rhi-dialog button:focus-visible {outline:3px solid #08766f;outline-offset:3px;}
@media(max-width:600px){.rhi-access{grid-template-columns:46px minmax(0,1fr);gap:10px}.rhi-access-icon{width:46px;height:46px;border-radius:14px}.rhi-access-action{grid-column:1/-1;box-sizing:border-box;}}
.rhi-backdrop { position: fixed; z-index: 9999; inset: 0; display: grid; place-items: center; padding: 20px; background: rgba(8, 30, 32, .68); }
.rhi-dialog { display: flex; width: min(940px, 100%); height: min(760px, 90vh); height: min(760px, 90dvh); min-height: 340px; flex-direction: column; overflow: hidden; border: 1px solid #d5e5e1; border-radius: 18px; background: #fff; box-shadow: 0 24px 80px rgba(0, 0, 0, .3); }
.rhi-dialog-head { display: flex; flex: 0 0 auto; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 18px; border-bottom: 1px solid #e2ece9; background: #f7fbfa; }
.rhi-dialog-title { display: grid; gap: 3px; color: #153b3e; font-size: 16px; font-weight: 800; }
.rhi-dialog-title small { color: #59716e; font-size: 12px; font-weight: 500; }
.rhi-dialog-actions { display: flex; flex: 0 0 auto; align-items: center; gap: 8px; }
.rhi-dialog-close { display: inline-flex; min-height: 40px; align-items: center; justify-content: center; padding: 0 12px; border: 1px solid #c8dcd7; border-radius: 9px; background: #fff; color: #075e59; font: inherit; font-size: 12px; font-weight: 700; text-decoration: none; cursor: pointer; }
.rhi-dialog-close { width: 40px; padding: 0; color: #17383d; font-size: 22px; }
.rhi-frame { width: 100%; min-height: 0; flex: 1 1 auto; border: 0; background: #f7fbfa; }
@media (max-width: 600px) {
  .rhi-access { padding: 14px; }
  .rhi-access-action { width: 100%; }
  .rhi-backdrop { align-items: end; padding: 8px; }
  .rhi-dialog { height: min(88dvh, 760px); min-height: 300px; border-radius: 16px 16px 10px 10px; }
  .rhi-dialog-head { align-items: flex-start; padding: 12px; }
  .rhi-dialog-title { font-size: 14px; }
  .rhi-dialog-actions { flex-wrap: wrap; justify-content: flex-end; }
}
@media (prefers-reduced-motion: reduce) {
  .rhi-access.is-live, .rhi-access-sparkles i, .rhi-access-badge svg, .rhi-access-notice svg, .rhi-access-sparkle { animation: none; }
  .rhi-access-action { transition: none; }
  .rhi-access-action:hover { transform: none; }
}
`;

export default function RhInformationAccess() {
  const [information, setInformation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const actionRef = useRef(null);
  const closeRef = useRef(null);

  useEffect(() => {
    let active = true;
    const loadInformation = async () => {
      try {
        const response = await fetch(`${API}/information-rh`);
        if (!response.ok) throw new Error(`Impossible de charger l’information RH (HTTP ${response.status}).`);
        const data = await response.json();
        if (!data || typeof data !== "object") throw new Error("La réponse de l’information RH est invalide.");
        if (active) {
          setInformation({
            text: typeof data.text === "string" ? data.text.trim() : "",
            link: typeof data.link === "string" ? data.link.trim() : "",
            urgent: data.urgent === true,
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
    return () => { active = false; };
  }, []);

  const safeLink = useMemo(() => {
    if (!information?.link) return "";
    try {
      const url = new URL(information.link);
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
    } catch {
      return "";
    }
  }, [information?.link]);

  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      actionRef.current?.focus();
    };
  }, [open]);

  const hasInformation = Boolean(information?.text || safeLink);
  const frameDocument = getTextDocument(information?.text, safeLink);
  useNotificationSound(hasInformation ? `${information.text}\n${safeLink}\n${information.urgent}` : "");

  return (
    <>
      <style>{STYLES}</style>
      <aside className={`rhi-access${information?.urgent ? " is-urgent" : ""}${hasInformation ? " is-live" : ""}`} aria-label="Informations RH" aria-busy={loading}>
        <span className="rhi-access-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 11v2a2 2 0 0 0 2 2h2l9 5V4l-9 5H5a2 2 0 0 0-2 2Z" fill="#ffffff30"/>
            <path d="M7 15l2 5h3l-2.2-6.2M19 9a4 4 0 0 1 0 6M21 6a8 8 0 0 1 0 12"/>
          </svg>
        </span>
        <div className="rhi-access-copy">
          <span className="rhi-access-eyebrow">COMMUNICATION INTERNE</span>
          <div className="rhi-access-heading">
            <span>Informations RH</span>
            {hasInformation && <span className={information.urgent ? "rhi-access-badge" : "rhi-access-notice"}><svg className="rhi-bell" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>{information.urgent ? "Urgent" : "À lire"}</span>}
          </div>
          <p className="rhi-access-label" aria-live="polite">
            {loading
              ? "Vérification des dernières informations publiées par l’équipe RH…"
              : error
                ? error
                : hasInformation
                  ? information.urgent
                    ? "Une information RH importante est disponible. Cliquez sur « Consulter l’information » pour lire le détail."
                    : "Une nouvelle communication de l’équipe RH est disponible."
                  : "Aucune information RH n’est publiée pour le moment."}
          </p>
        </div>
        {!loading && hasInformation && (
          <button ref={actionRef} className="rhi-access-action" type="button" onClick={() => setOpen(true)}>
            Lire l’information <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
          </button>
        )}
      </aside>

      {open && createPortal(
        <div className="rhi-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}>
          <section className="rhi-dialog" role="dialog" aria-modal="true" aria-labelledby="rhi-dialog-title">
            <header className="rhi-dialog-head">
              <div className="rhi-dialog-title" id="rhi-dialog-title">
                <span>{information?.urgent ? "Information RH — importante et urgente" : "Information RH"}</span>
                <small>Publication de l’équipe des ressources humaines</small>
              </div>
              <div className="rhi-dialog-actions">
                <button ref={closeRef} className="rhi-dialog-close" type="button" onClick={() => setOpen(false)} aria-label="Fermer">
                  ×
                </button>
              </div>
            </header>
            <iframe
              className="rhi-frame"
              title="Contenu de l’information RH"
              srcDoc={frameDocument}
              sandbox="allow-popups allow-popups-to-escape-sandbox"
              referrerPolicy="no-referrer"
            />
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}
