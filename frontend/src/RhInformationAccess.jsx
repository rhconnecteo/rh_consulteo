import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import useNotificationSound from "./shared/useNotificationSound.jsx";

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
.rhi-access {
  position: relative; overflow: hidden; outline: 2px solid transparent; outline-offset: 2px;
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  flex: 0 0 auto; margin-block: 12px;
  padding: 15px 18px; border: 1px solid #a9ddd5; border-left: 6px solid #0abAB5;
  border-radius: 16px; background: linear-gradient(110deg, #e6f8f5, #fff 76%);
  box-shadow: 0 7px 20px rgba(8, 92, 86, .08); color: #153b3e;
}
.rhi-access.is-urgent { border-color: #efb8ae; border-left-color: #c8372d; background: linear-gradient(110deg, #fff0ed, #fff 76%); }
.rhi-access.is-live { animation: rhi-attention 2s ease-in-out infinite; }
.rhi-access-copy { display: grid; min-width: 0; gap: 5px; }
.rhi-access-sparkles { position: absolute; z-index: 0; inset: 0; overflow: hidden; pointer-events: none; }
.rhi-access-sparkles i { position: absolute; color: #d7a327; font-size: 12px; font-style: normal; opacity: 0; text-shadow: 0 0 7px rgba(247,195,73,.8); animation: rhi-scatter 3s ease-in-out infinite; }
.rhi-access-sparkles i::before { content: "✦"; }
.rhi-access-sparkles i:nth-child(1) { top: 8%; left: 8%; animation-delay: -.2s; }
.rhi-access-sparkles i:nth-child(2) { top: 20%; left: 29%; animation-delay: -1.4s; }
.rhi-access-sparkles i:nth-child(3) { top: 12%; left: 53%; animation-delay: -2.3s; }
.rhi-access-sparkles i:nth-child(4) { top: 25%; left: 78%; animation-delay: -.8s; }
.rhi-access-sparkles i:nth-child(5) { top: 58%; left: 17%; animation-delay: -1.8s; }
.rhi-access-sparkles i:nth-child(6) { top: 67%; left: 43%; animation-delay: -.5s; }
.rhi-access-sparkles i:nth-child(7) { top: 55%; left: 66%; animation-delay: -2.6s; }
.rhi-access-sparkles i:nth-child(8) { top: 75%; left: 91%; animation-delay: -1.1s; }
.rhi-access-copy, .rhi-access-action { position: relative; z-index: 1; }
.rhi-access-heading { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; color: #075d59; font-size: 15px; font-weight: 800; }
.rhi-access.is-urgent .rhi-access-heading { color: #a52e25; }
.rhi-access-icon { display: inline-flex; color: #078a86; }
.rhi-access.is-urgent .rhi-access-icon { color: #c8372d; }
.rhi-access-label { color: #536e6c; font-size: 13px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
.rhi-access-badge { display: inline-flex; align-items: center; gap: 7px; padding: 4px 10px; border-radius: 999px; background: #fee2e2; color: #a5221a; font-size: 10px; font-weight: 900; letter-spacing: .06em; white-space: nowrap; }
.rhi-access-badge svg { width: 26px; height: 26px; color: #e31b23; transform-origin: top center; animation: rhi-bell .72s ease-in-out infinite; }
.rhi-access-sparkle { color: #e8ba53; animation: rhi-sparkle 1.6s ease-in-out infinite; }
.rhi-access-notice { display: inline-flex; align-items: center; gap: 7px; padding: 4px 10px; border: 1px solid #f87171; border-radius: 999px; background: linear-gradient(135deg, #fff1f0, #ffdada); color: #991b1b; box-shadow: 0 3px 12px rgba(185, 28, 28, .18); font-size: 10px; font-weight: 900; letter-spacing: .06em; white-space: nowrap; }
.rhi-access-notice svg { width: 26px; height: 26px; color: #e31b23; transform-origin: top center; animation: rhi-bell .72s ease-in-out infinite; }
.rhi-access.is-urgent .rhi-access-notice { border-color: #efb8ae; background: #fee2e2; color: #a5221a; }
@keyframes rhi-bell { 0%, 100% { opacity: 1; transform: rotate(0) scale(1); filter: drop-shadow(0 0 1px rgba(227,27,35,.4)); } 15%, 45%, 75% { opacity: .6; transform: rotate(18deg) scale(1.16); filter: drop-shadow(0 0 6px rgba(227,27,35,.9)); } 30%, 60% { opacity: 1; transform: rotate(-18deg) scale(1.08); filter: drop-shadow(0 0 4px rgba(227,27,35,.8)); } 90% { opacity: .8; transform: rotate(0) scale(1.12); } }
@keyframes rhi-sparkle { 0%, 100% { opacity: .55; transform: scale(.75) rotate(0); } 50% { opacity: 1; transform: scale(1.15) rotate(18deg); } }
@keyframes rhi-scatter { 0%, 100% { opacity: 0; transform: translate3d(-4px, 6px, 0) scale(.45) rotate(0); } 30%, 65% { opacity: .9; } 50% { opacity: 1; transform: translate3d(6px, -6px, 0) scale(1.1) rotate(35deg); } }
@keyframes rhi-attention { 0%, 100% { outline-color: rgba(220,38,38,.12); box-shadow: 0 7px 20px rgba(8,92,86,.08), 0 0 0 0 rgba(220,38,38,0); } 50% { outline-color: rgba(220,38,38,.9); box-shadow: 0 8px 24px rgba(8,92,86,.12), 0 0 0 6px rgba(220,38,38,.18), 0 0 24px rgba(220,38,38,.24); } }
.rhi-access-action {
  display: inline-flex; flex: 0 0 auto; align-items: center; justify-content: center; gap: 9px;
  min-height: 44px; padding: 0 16px; border: 0; border-radius: 11px;
  background: linear-gradient(110deg, #075e59, #0abAB5); color: #fff;
  cursor: pointer; font: inherit; font-size: 13px; font-weight: 800;
  box-shadow: 0 5px 13px rgba(7, 94, 89, .2); transition: transform .18s ease, filter .18s ease;
}
.rhi-access-action:hover { transform: translateY(-1px); filter: brightness(1.06); }
.rhi-access-action:focus-visible, .rhi-dialog button:focus-visible { outline: 3px solid #f59e0b; outline-offset: 3px; }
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
  .rhi-access { align-items: stretch; flex-direction: column; padding: 14px; }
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
        {hasInformation && (
          <span className="rhi-access-sparkles" aria-hidden="true">
            {Array.from({ length: 8 }, (_, index) => <i key={index} />)}
          </span>
        )}
        <div className="rhi-access-copy">
          <div className="rhi-access-heading">
            <span className="rhi-access-icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 11v2a2 2 0 0 0 2 2h2l9 5V4l-9 5H5a2 2 0 0 0-2 2Z" />
                <path d="M7 15l2 5h3l-2.2-6.2M19 9a4 4 0 0 1 0 6" />
              </svg>
            </span>
            <span>Informations RH</span>
            {hasInformation && (
              information.urgent ? (
                <span className="rhi-access-badge">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
                    <path d="M10 21h4" />
                  </svg>
                  IMPORTANT · URGENT
                  <span className="rhi-access-sparkle" aria-hidden="true">✦</span>
                </span>
              ) : (
                <span className="rhi-access-notice">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
                    <path d="M10 21h4" />
                  </svg>
                  À LIRE
                  <span className="rhi-access-sparkle" aria-hidden="true">✦</span>
                </span>
              )
            )}
          </div>
          <p className="rhi-access-label" aria-live="polite">
            {loading
              ? "Vérification des dernières informations publiées par l’équipe RH…"
              : error
                ? error
                : hasInformation
                  ? information.urgent
                    ? "Une information RH importante est disponible. Cliquez sur « Consulter l’information » pour lire le détail."
                    : "Une information RH est disponible. Cliquez sur « Consulter l’information » pour la lire."
                  : "Aucune information RH n’est publiée pour le moment."}
          </p>
        </div>
        {!loading && hasInformation && (
          <button ref={actionRef} className="rhi-access-action" type="button" onClick={() => setOpen(true)}>
            Consulter l’information <span aria-hidden="true">→</span>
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
