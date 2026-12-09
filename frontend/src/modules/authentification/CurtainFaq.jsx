import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { REGLEMENT_INTERIEUR } from "./curtainRegulation.js";

const SERVICE_TABS = [
  ["sante", "Consultation"],
  ["cantine", "Cantine"],
  ["transport-administratif", "Transport Jour"],
  ["transport-nuit", "Transport Nuit"],
];

const MAX_PULL = 110;

/* ---------- Cordon à tirer (bleu Tiffany + argent) ---------- */
function Cord({ label, length, onPull, uid, inside = false }) {
  const [dy, setDy] = useState(0);
  const [dragging, setDragging] = useState(false);
  const gesture = useRef(null);
  const threshold = 65;
  const down = (e) => {
    if (!e.isPrimary || e.button !== 0 || gesture.current) return;
    e.preventDefault();
    gesture.current = { id: e.pointerId, y: e.clientY };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    if (gesture.current?.id !== e.pointerId) return;
    setDy(Math.max(0, Math.min(MAX_PULL, e.clientY - gesture.current.y)));
  };
  const release = (cancel, e) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    setDragging(false);
    setDy(0);
    if (!cancel && e.clientY - g.y >= threshold) onPull();
  };
  const key = (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    if (!e.repeat) onPull();
  };

  return (
    <div
      className={`cf-cord${inside ? " cf-cord-inside" : ""}${dragging ? " is-drag" : ""}`}
      role="button"
      tabIndex={0}
      aria-label={label}
      title={`${label} — Tirer vers le bas`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={(e) => release(false, e)}
      onPointerCancel={(e) => release(true, e)}
      onLostPointerCapture={(e) => release(true, e)}
      onKeyDown={key}
    >
      <span className="cf-ring" />
      <span
        className="cf-rope"
        style={{ height: length + dy, transition: dragging ? "none" : "height .55s cubic-bezier(.3,1.9,.5,1)" }}
      />
      <svg className="cf-tassel" width="34" height="74" viewBox="0 0 34 74" aria-hidden="true">
        <defs>
          <linearGradient id={`cf-t-${uid}`} x1="0" x2="1">
            <stop offset="0" stopColor="#07554F" />
            <stop offset=".45" stopColor="#A5E2D5" />
            <stop offset="1" stopColor="#063B37" />
          </linearGradient>
          <linearGradient id={`cf-s-${uid}`} x1="0" x2="1">
            <stop offset="0" stopColor="#8FA5A8" />
            <stop offset=".5" stopColor="#F4FAFB" />
            <stop offset="1" stopColor="#8A9FA3" />
          </linearGradient>
        </defs>
        <circle cx="17" cy="8" r="7.5" fill={`url(#cf-t-${uid})`} />
        <path d="M11 15h12l3 9H8z" fill={`url(#cf-t-${uid})`} />
        <rect x="7" y="23" width="20" height="5" rx="2.5" fill={`url(#cf-s-${uid})`} />
        <path d="M7 28h20l4 45H3z" fill={`url(#cf-t-${uid})`} />
        {[9, 12.5, 16, 19.5, 23, 26.5].map((x) => (
          <path key={x} d={`M${x} 30L${x + (x - 17) * 0.35} 72`} stroke="#04605D" strokeWidth=".9" opacity=".5" />
        ))}
        <path d="M5 66h24" stroke={`url(#cf-s-${uid})`} strokeWidth="1.5" />
      </svg>
      <span className="cf-label">{uid === "reg" ? <>Règlement intérieur<br />Connecteo</> : label}</span>
      {!inside && dragging && <span className={`cf-discovery${dy >= threshold ? " is-ready" : ""}`} aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14m-6-6 6 6 6-6"/></svg><span>{dy >= threshold ? "Relâchez pour ouvrir" : dragging ? "Continuez" : ""}</span></span>}
    </div>
  );
}

/* ---------- Embrasse (cordon d'attache) avec gland ---------- */
function Tieback() {
  return (
    <div className="cf-tieback" aria-hidden="true">
      <svg viewBox="0 0 150 150" width="150" height="150">
        <defs>
          <linearGradient id="cf-tb-rope" x1="0" x2="1">
            <stop offset="0" stopColor="#8FA5A8" />
            <stop offset=".5" stopColor="#FAFEFF" />
            <stop offset="1" stopColor="#8A9FA3" />
          </linearGradient>
          <linearGradient id="cf-tb-tas" x1="0" x2="1">
            <stop offset="0" stopColor="#06807C" />
            <stop offset=".5" stopColor="#6FE3DD" />
            <stop offset="1" stopColor="#057A77" />
          </linearGradient>
        </defs>
        {/* corde torsadée qui enserre le rideau */}
        <path d="M0 34 C34 52 74 54 112 36" fill="none" stroke="#04605D" strokeWidth="13" strokeLinecap="round" opacity=".35" transform="translate(0 4)" />
        <path d="M0 30 C34 48 74 50 112 32" fill="none" stroke="url(#cf-tb-rope)" strokeWidth="11" strokeLinecap="round" />
        <path d="M0 30 C34 48 74 50 112 32" fill="none" stroke="#0A9E99" strokeWidth="11" strokeLinecap="round" strokeDasharray="3 7" opacity=".85" />
        {/* nœud */}
        <circle cx="116" cy="33" r="11" fill="url(#cf-tb-tas)" stroke="#04605D" strokeWidth="1" />
        <circle cx="113" cy="30" r="3.5" fill="#CFFBF8" opacity=".8" />
        {/* cordons pendants */}
        <path d="M112 42 C104 62 108 76 106 92" fill="none" stroke="url(#cf-tb-rope)" strokeWidth="5" strokeLinecap="round" />
        <path d="M120 42 C130 60 124 76 128 92" fill="none" stroke="url(#cf-tb-rope)" strokeWidth="5" strokeLinecap="round" />
        {/* gland */}
        <g transform="translate(117 88)">
          <circle cx="0" cy="6" r="8" fill="url(#cf-tb-tas)" />
          <rect x="-9" y="13" width="18" height="5" rx="2.5" fill="url(#cf-tb-rope)" />
          <path d="M-9 18h18l5 40h-28z" fill="url(#cf-tb-tas)" />
          {[-6, -3, 0, 3, 6].map((x) => <path key={x} d={`M${x} 20L${x * 1.5} 57`} stroke="#04605D" strokeWidth=".8" opacity=".5" />)}
        </g>
      </svg>
    </div>
  );
}

/* ---------- Rideau + cordons ---------- */
export default function CurtainFaq({ sections = [], regulation = REGLEMENT_INTERIEUR, selectedService = "sante" }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const closeRef = useRef(null);
  const [mode, setMode] = useState("tools");
  const [service, setService] = useState(selectedService === "transport" ? "transport-administratif" : selectedService);

  const show = (nextMode) => {
    setSearch("");
    setMode(nextMode);
    setService(selectedService === "transport" ? "transport-administratif" : selectedService);
    setOpen(true);
  };
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    const focused = document.activeElement;
    closeRef.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
      focused?.focus();
    };
  }, [open]);

  const visible = sections
    .map((s, index) => ({ ...s, index }))
    .filter((s) => service.startsWith("transport-") ? s.service === "transport" && s.id === service : s.service === service);

  const curtain = (
    <div className={`cf-overlay${open ? " is-open" : ""}`} aria-hidden={!open}>
      <style>{CF_CSS}</style>
      <div className="cf-scrim" onMouseDown={close} />

      <div className="cf-assembly" role="dialog" aria-modal="true" aria-label={mode === "tools" ? "Informations sur les outils" : "Règlement intérieur Connecteo"}>
        <div className="cf-rod"><span className="cf-finial cf-finial-l" /><span className="cf-finial cf-finial-r" /></div>
        <div className="cf-valance"><span className="cf-valance-trim" /></div>

        <Cord inside uid="in" label="Tirez pour remonter" length={74} onPull={close} />

        <div className="cf-drape">
          {/* Turbulence : ondulation du tissu sous le souffle */}
          <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
            <filter id="cf-air" x="-10%" y="-5%" width="120%" height="110%">
              <feTurbulence type="fractalNoise" baseFrequency="0.006 0.003" numOctaves="1" seed="4" result="noise">
                {open && <animate attributeName="baseFrequency" dur="7s" values="0.006 0.003;0.010 0.005;0.007 0.002;0.006 0.003" repeatCount="indefinite" />}
              </feTurbulence>
              <feDisplacementMap in="SourceGraphic" in2="noise" scale="34" xChannelSelector="R" yChannelSelector="G" />
            </filter>
          </svg>
          <div className="cf-sheer" aria-hidden="true" />

          <div className="cf-panel cf-panel-left" aria-hidden="true">
            <div className="cf-wind"><div className="cf-fabric" /></div>
            <Tieback />
          </div>
          <div className="cf-panel cf-panel-right" aria-hidden="true">
            <div className="cf-wind"><div className="cf-fabric" /></div>
            <Tieback />
          </div>

          <div className="cf-card">
            <div className="cf-card-head">
              <div>
                <h2 className="cf-title">{mode === "tools" ? "Prestataire Connecteo" : "Règlement intérieur Connecteo"}</h2>
                <p className="cf-sub">{mode === "tools" ? "Services et démarches à connaître." : "Les règles à respecter au quotidien."}</p>
              </div>
              <button ref={closeRef} className="cf-close" type="button" onClick={close} aria-label="Fermer et remonter le rideau"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
            </div>

            <div className="cf-body" key={mode + service}>
              {mode === "tools" ? (
                <>
                  <div className="cf-pills">
                    {SERVICE_TABS.map(([id, name]) => (
                      <button key={id} type="button" className="cf-pill" data-service={id} aria-pressed={service === id} onClick={() => setService(id)}>
                        {id.startsWith("transport-") && <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">{id === "transport-nuit" ? <path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/> : <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></>}</svg>}
                        {name}
                      </button>
                    ))}
                  </div>
                  {visible.length > 0 ? visible.map((section) => (
                    <article className={section.service === "transport" ? "cf-transport-section" : "cf-tool-section"} data-shift={section.id === "transport-nuit" ? "night" : "day"} key={section.index}>
                      {section.service === "transport" ? (
                        <>
                          <header className="cf-transport-header">
                            <div className="cf-transport-symbol" aria-hidden="true">
                              <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                                {section.id === "transport-nuit" ? <path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/> : <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></>}
                              </svg>
                            </div>
                            <div><span className="cf-transport-kicker">{section.id === "transport-nuit" ? "À PARTIR DE 18 H" : "DE 8 H À 17 H"}</span><h3>{section.title}</h3><p>{section.summary}</p></div>
                          </header>
                          <div className="cf-transport-faq">{section.faqs.map(([question, answer], index) => (
                            <div key={question} className="cf-transport-question">
                              <span className="cf-transport-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                              <div><h4>{question}</h4><p>{answer}</p></div>
                            </div>
                          ))}</div>
                        </>
                      ) : <>
                        <h3>{section.title}</h3>
                        <p className="cf-tool-summary">{section.summary}</p>
                        <ul className="cf-tool-rules">{section.rules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
                      </>}
                    </article>
                  )) : <p className="cf-empty">Aucune information disponible pour cet outil.</p>}
                </>
              ) : (
                <><label className="cf-search">Rechercher dans le règlement<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Rechercher un article ou un mot-clé"/></label><ol className="cf-rules">
                  {regulation.map(([title, text], i) => ({title,text,i})).filter(({title,text})=>`${title} ${text}`.toLocaleLowerCase("fr").includes(search.trim().toLocaleLowerCase("fr"))).map(({title,text,i}) => (
                    <li key={title}>
                      <span className="cf-num">{i + 1}</span>
                      <div><strong>{title}</strong><p>{text}</p></div>
                    </li>
                  ))}
                </ol>{!regulation.some(([title,text])=>`${title} ${text}`.toLocaleLowerCase("fr").includes(search.trim().toLocaleLowerCase("fr"))) && <p>Aucun résultat.</p>}</>
              )}
            </div>
          </div>
          <div className="cf-hem" />
        </div>
      </div>
    </div>
  );

  return (
    <>
      <style>{CF_CSS}</style>
      <div className="cf-cord-area"><div className="cf-cords">
        <Cord uid="services" label="Prestataire Connecteo" length={12} onPull={() => show("tools")} />
        <Cord uid="reg" label="Règlement intérieur Connecteo" length={12} onPull={() => show("regle")} />
      </div><p className="cf-common-hint">↓ Tirez un cordon pour ouvrir</p></div>
      {typeof document !== "undefined" ? createPortal(curtain, document.body) : null}
    </>
  );
}

/* ---------- Styles ---------- */
const GRAIN = "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .7 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

const CF_CSS = `
  .cf-transport-section { --transport-accent:#176b60; --transport-tint:#eaf6ef; margin:20px 0 32px; border:1px solid #d5e2df; border-radius:22px; overflow:hidden; background:#f8fbfa; }
  .cf-transport-section[data-shift="night"] { --transport-accent:#395c94; --transport-tint:#eaf0fb; }
  .cf-transport-header { display:flex; align-items:center; gap:16px; padding:24px; background:#e0f1e9; color:#17483e; }
  .cf-transport-section[data-shift="night"] .cf-transport-header { background:#172e49; color:#f4f7ff; }
  .cf-transport-symbol { display:grid; place-items:center; width:54px; height:54px; flex-shrink:0; border:1px solid currentColor; border-radius:18px; }
  .cf-transport-kicker { font-size:11px; font-weight:800; letter-spacing:1.5px; }
  .cf-transport-header h3 { font-size:clamp(19px,2.4vw,28px); line-height:1.2; margin:6px 0; color:inherit; }
  .cf-transport-header p { margin:0; font-size:13px; line-height:1.6; color:inherit; }
  .cf-transport-faq { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; padding:18px; }
  .cf-transport-question { display:flex; align-items:flex-start; gap:12px; border:1px solid #dce6e3; border-radius:15px; background:#fff; padding:16px; }
  .cf-transport-number { flex-shrink:0; display:grid; place-items:center; width:32px; height:32px; border-radius:10px; background:var(--transport-tint); color:var(--transport-accent); font-size:12px; font-weight:800; }
  .cf-transport-question h4 { margin:3px 0 8px; color:#183d38; font-size:14px; line-height:1.5; font-weight:750; }
  .cf-transport-question p { margin:0; font-size:13px; line-height:1.7; color:#405c58; overflow-wrap:anywhere; }
  @media(max-width:760px) { .cf-transport-faq { grid-template-columns:1fr; padding:12px; } .cf-transport-header { padding:16px; gap:12px; } .cf-transport-question { padding:13px; } }
  .cf-pill[data-service="transport"][aria-pressed="true"] { background:#dbeafe; color:#1e40af; border-color:#93c5fd; }

  @keyframes cf-swing { 0%,100% { transform: rotate(0); } 25% { transform: rotate(2.2deg); } 75% { transform: rotate(-2.2deg); } }
  @keyframes cf-rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes cf-ripple { 0%,100% { background-position: 0 0, 0 0, 0 0, 0 0, 0 0, 0 0; } 50% { background-position: 0 0, 14px 0, 0 0, 0 0, 0 0, 0 0; } }

  /* ----- Cordons accrochés en haut à droite ----- */
  .cf-cords { position: absolute; top: 0; right: clamp(22px, 4vw, 54px); z-index: 6; display: flex; gap: 28px; align-items: flex-start; padding: 0 4px; }
  .cf-cords::before { content: ""; position: absolute; top: 0; left: -14px; right: -14px; height: 10px; border-radius: 0 0 6px 6px; background: linear-gradient(#F4FBFC, #AFC3C6 55%, #6E8689); box-shadow: 0 3px 10px rgba(2,50,48,.5); }
  .cf-cord { position: relative; display: flex; flex-direction: column; align-items: center; padding-top: 6px; cursor: grab; touch-action: none; user-select: none; transform-origin: top center; outline: none; }
  .cf-cord.is-drag { cursor: grabbing; }
  .cf-cord:hover .cf-tassel, .cf-cord:focus-visible .cf-tassel { animation: cf-swing 1.2s ease-in-out; }
  .cf-cord:focus-visible .cf-label { outline: 3px solid #FBC95A; outline-offset: 2px; }
  .cf-ring { position: relative; z-index: 1; width: 22px; height: 22px; margin-top: -2px; border: 4px solid #E4EEF0; border-radius: 50%; background: radial-gradient(circle at 35% 28%, #B9FFFB 0, #2ED8D1 38%, #078A86 78%, #034745 100%); box-shadow: 0 3px 8px rgba(2,50,48,.55), inset 1px 2px 4px rgba(255,255,255,.5); }
  .cf-rope { display: block; width: 7px; border-radius: 4px; background: repeating-linear-gradient(155deg, #F4FBFC 0 4px, #19B8B2 4px 7px, #C9F4F1 7px 10px); box-shadow: 2px 0 4px rgba(2,50,48,.4), inset 1px 0 1px rgba(255,255,255,.7); }
  .cf-tassel { display: block; transform-origin: top center; filter: drop-shadow(0 3px 3px rgba(0,0,0,.35)); }
  .cf-label { margin-top: 4px; padding: 3px 10px; border-radius: 999px; background: rgba(255,255,255,.95); color: #055C5A; font: 700 11px 'DM Sans', system-ui, sans-serif; white-space: nowrap; box-shadow: 0 2px 8px rgba(0,0,0,.25); }

  /* ----- Rideau (plein écran) ----- */
  .cf-overlay { position: fixed; inset: 0; z-index: 60; overflow: hidden; pointer-events: none; visibility: hidden; transition: visibility 0s .45s; font-family: 'DM Sans', 'Segoe UI', system-ui, sans-serif; }
  .cf-overlay.is-open { pointer-events: auto; visibility: visible; transition-delay: 0s; }
  .cf-scrim { position: absolute; inset: 0; background: rgba(2,30,30,.6); opacity: 0; transition: opacity .25s ease; }
  .cf-overlay.is-open .cf-scrim { opacity: 1; }
  .cf-assembly { position: absolute; inset: 0; display: flex; flex-direction: column; transform: translateY(-104%); transition: transform .42s cubic-bezier(.55,0,.6,1); }
  .cf-overlay.is-open .cf-assembly { transform: translateY(0); transition: transform .55s cubic-bezier(.2,.9,.3,1.04); }

  /* tringle argent brossé + embouts */
  .cf-rod { position: relative; z-index: 6; flex: 0 0 auto; height: 16px; margin: 0 26px; border-radius: 8px; background: linear-gradient(#FFFFFF, #C6D6D9 30%, #7D9598 70%, #4E6568); box-shadow: 0 5px 10px rgba(0,0,0,.5); }
  .cf-finial { position: absolute; top: -7px; width: 30px; height: 30px; border-radius: 50%; background: radial-gradient(circle at 34% 28%, #FFFFFF, #B5C8CB 45%, #587074 100%); box-shadow: 0 3px 7px rgba(0,0,0,.5); }
  .cf-finial::after { content: ""; position: absolute; inset: 8px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #B9FFFB, #0ABAB5 60%, #057A77); }
  .cf-finial-l { left: -22px; } .cf-finial-r { right: -22px; }

  /* lambrequin en velours Tiffany, tombant en plis, avec galon et franges */
  .cf-valance { position: relative; z-index: 5; flex: 0 0 auto; height: 76px; margin-top: -4px;
    background:
      linear-gradient(180deg, rgba(0,35,34,.6) 0, rgba(0,35,34,0) 30%, rgba(255,255,255,.1) 60%, rgba(0,35,34,.35) 100%),
      repeating-linear-gradient(90deg, rgba(1,62,60,.62) 0, rgba(1,62,60,0) 18px, rgba(255,255,255,.3) 38px, rgba(255,255,255,0) 50px, rgba(1,62,60,.62) 76px),
      repeating-linear-gradient(90deg, rgba(1,62,60,.3) 0, rgba(255,255,255,.1) 33px, rgba(1,62,60,.3) 109px),
      #0ABAB5;
    box-shadow: 0 10px 18px rgba(0,30,30,.55); }
  .cf-valance::before { content: ""; position: absolute; inset: 0; background-image: ${GRAIN}; mix-blend-mode: soft-light; opacity: .5; pointer-events: none; }
  .cf-valance-trim { position: absolute; left: 0; right: 0; bottom: 0; height: 12px; background: linear-gradient(#FBFEFE, #B5C7CA 45%, #6C8386); box-shadow: 0 2px 4px rgba(0,0,0,.4); }
  .cf-valance-trim::before { content: ""; position: absolute; left: 0; right: 0; top: 4px; height: 2px; background: repeating-linear-gradient(90deg, #0A9E99 0 5px, transparent 5px 9px); }
  .cf-valance-trim::after { content: ""; position: absolute; left: 0; right: 0; top: 100%; height: 22px; background: repeating-linear-gradient(90deg, #E6F0F1 0 2px, #9DB1B4 2px 3px, #14B9B3 3px 4px, transparent 4px 6px); -webkit-mask-image: linear-gradient(#000 60%, transparent); mask-image: linear-gradient(#000 60%, transparent); filter: drop-shadow(0 3px 2px rgba(0,0,0,.3)); }

  /* ----- Zone du rideau ----- */
  .cf-drape { position: relative; flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; isolation: isolate; overflow: hidden; padding: 38px clamp(18px, 10vw, 150px) 70px; background: #043F3D; }

  /* voilage clair derrière (lumière de fenêtre) */
  .cf-sheer { position: absolute; inset: 0; z-index: 0;
    background:
      linear-gradient(180deg, rgba(3,60,58,.7) 0, rgba(3,60,58,0) 22%),
      repeating-linear-gradient(90deg, rgba(255,255,255,0) 0, rgba(255,255,255,.2) 10px, rgba(255,255,255,0) 22px, rgba(2,90,88,.12) 34px),
      radial-gradient(ellipse 60% 70% at 50% 45%, #F0FFFE 0, #BDF1EE 40%, #6FD3CE 100%); }

  /* panneaux de rideau, relevés par une embrasse */
  .cf-panel { position: absolute; z-index: 1; top: 0; bottom: 0; width: 37%; pointer-events: none; filter: drop-shadow(8px 6px 12px rgba(0,25,25,.6)); }
  .cf-panel-left { left: 0; }
  .cf-panel-right { right: 0; transform: scaleX(-1); filter: drop-shadow(-8px 6px 12px rgba(0,25,25,.6)); }
  .cf-fabric { position: absolute; inset: 0;
    clip-path: polygon(0 0, 100% 0, 99.5% 12%, 97% 24%, 91% 36%, 82% 46%, 72% 53%, 62% 57.5%, 58% 59%, 63% 62%, 74% 68%, 85% 77%, 93% 87%, 98% 95%, 100% 100%, 0 100%);
    background:
      /* ombre de serrage autour de l'embrasse */
      radial-gradient(ellipse 28% 9% at 60% 59%, rgba(0,45,44,.8) 0, rgba(0,45,44,0) 100%),
      /* reflet satiné qui bouge lentement */
      linear-gradient(104deg, rgba(255,255,255,0) 18%, rgba(255,255,255,.32) 36%, rgba(255,255,255,0) 54%, rgba(255,255,255,.14) 78%, rgba(255,255,255,0) 92%),
      /* ombre du haut (sous le lambrequin) et lumière sur le bas */
      linear-gradient(180deg, rgba(0,40,39,.65) 0, rgba(0,40,39,0) 18%, rgba(0,40,39,0) 62%, rgba(0,40,39,.4) 100%),
      /* grands plis profonds */
      repeating-linear-gradient(90deg, rgba(1,58,56,.78) 0, rgba(1,58,56,0) 20px, rgba(255,255,255,.38) 38px, rgba(255,255,255,0) 52px, rgba(1,58,56,.78) 76px),
      /* plis secondaires irréguliers */
      repeating-linear-gradient(90deg, rgba(1,58,56,.38) 0, rgba(255,255,255,.12) 29px, rgba(1,58,56,.38) 113px),
      #0ABAB5;
    background-size: 100% 100%, 260% 100%, 100% 100%, auto, auto, auto;
    animation: cf-ripple 9s ease-in-out infinite; }
  /* grain velours */
  .cf-fabric::after { content: ""; position: absolute; inset: 0; background-image: ${GRAIN}; mix-blend-mode: soft-light; opacity: .55; }
  /* bord intérieur légèrement doublé */
  .cf-fabric::before { content: ""; position: absolute; inset: 0; z-index: 1; background: linear-gradient(90deg, transparent 90%, rgba(255,255,255,.25) 97%, rgba(0,50,48,.4) 100%); }

  .cf-tieback { position: absolute; z-index: 2; top: calc(59% - 46px); left: calc(26% - 6px); width: 150px; height: 150px; filter: drop-shadow(0 6px 5px rgba(0,25,25,.55)); }
  .cf-panel-right .cf-tieback { }

  /* ourlet du bas avec galon argenté */
  .cf-hem { position: absolute; left: 0; right: 0; bottom: 0; z-index: 3; height: 34px; pointer-events: none; background: linear-gradient(rgba(0,35,34,0), rgba(0,35,34,.5)); }
  .cf-hem::before { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 12px; background: linear-gradient(#FBFEFE, #B5C7CA 50%, #6C8386); }

  /* ----- Carte de contenu posée sur le rideau ----- */
  .cf-card { position: relative; z-index: 4; width: min(780px, 100%); max-height: 100%; display: flex; flex-direction: column; border: 2px solid #0ABAB5; border-radius: 20px; background: #F8FEFD; color: #123D3B; box-shadow: 0 0 0 5px rgba(255,255,255,.7), 0 28px 70px rgba(0,30,30,.6); overflow: hidden; opacity: 0; }
  .cf-overlay.is-open .cf-card { animation: cf-rise .3s .35s ease both; }
  .cf-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; padding: 18px 22px 10px; }
  .cf-title { margin: 0; font-family: 'Bricolage Grotesque', 'Segoe UI', system-ui, sans-serif; font-weight: 800; font-size: 24px; color: #055C5A; }
  .cf-sub { margin: 3px 0 0; font-size: 14px; color: #3D6A67; }
  .cf-close { flex: 0 0 auto; width: 38px; height: 38px; border: 1.5px solid #0ABAB5; border-radius: 11px; background: #fff; color: #055C5A; font-size: 16px; cursor: pointer; }
  .cf-close:hover { background: #E3F7F5; }
  .cf-body { overflow-y: auto; padding: 12px 22px 22px; }
  .cf-pills { display: flex; gap: 8px; margin-bottom: 12px; }
  .cf-pill { padding: 7px 16px; border: 1.5px solid #0ABAB5; border-radius: 999px; background: #fff; color: #078A86; font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
  .cf-pill[aria-pressed="true"] { background: #055C5A; border-color: #055C5A; color: #fff; }
  .cf-tool-section { margin-top: 12px; padding: 14px; border: 1px solid #CDEBE8; border-radius: 13px; background: #fff; }
  .cf-tool-section h3 { margin: 0; color: #055C5A; font-size: 16px; }
  .cf-tool-summary { margin: 4px 0 10px; color: #3D6A67; font-size: 13px; }
  .cf-tool-rules { display: grid; gap: 7px; margin: 0; padding: 0 0 0 18px; color: #1F4A48; font-size: 14px; line-height: 1.55; }
  .cf-tool-rules li::marker { color: #0ABAB5; }
  .cf-empty { color: #3D6A67; }
  .cf-rules { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
  .cf-rules li { display: flex; gap: 12px; align-items: flex-start; padding: 13px; border: 1px solid #CDEBE8; border-radius: 13px; background: #FFFFFF; }
  .cf-num { flex: 0 0 auto; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 9px; background: linear-gradient(135deg, #055C5A, #0ABAB5); color: #fff; font-weight: 800; font-size: 14px; }
  .cf-rules strong { display: block; color: #055C5A; font-size: 15px; }
  .cf-rules p { margin: 3px 0 0; color: #1F4A48; font-size: 14px; line-height: 1.55; }

  /* cordon intérieur pour remonter le rideau */
  .cf-cord-inside { position: absolute; z-index: 7; top: 14px; right: clamp(8px, 5vw, 72px); }

  @media (max-width: 900px) {
    .cf-panel { width: 44%; }
  }
  @media (max-width: 640px) {
    .cf-overlay.is-open .cf-wind { filter: none; }
    .cf-drape { padding: 26px 10px 60px; }
    .cf-panel { width: 52%; opacity: .92; }
    .cf-tieback { transform: scale(.7); transform-origin: top left; }
    .cf-valance { height: 60px; }
    .cf-card-head, .cf-body { padding-left: 16px; padding-right: 16px; }
    .cf-cords { gap: 20px; }
  }
  /* ----- Souffle d'air : le haut reste fixe, le bas se soulève ----- */
  .cf-wind { position: absolute; top: 0; bottom: 0; left: -24px; right: 0; transform-origin: top left; }
  .cf-overlay.is-open .cf-wind { filter: url(#cf-air); animation: cf-gust 5.5s ease-in-out infinite; }
  .cf-overlay.is-open .cf-panel-right .cf-wind { animation-delay: -2.1s; }
  .cf-overlay.is-open .cf-fabric { animation: cf-ripple 4s ease-in-out infinite; }
  .cf-overlay.is-open .cf-sheer { animation: cf-sheer 6s ease-in-out infinite; }
  .cf-overlay.is-open .cf-tieback { animation: cf-sway 5.5s ease-in-out infinite; }
  .cf-overlay.is-open .cf-valance-trim::after { animation: cf-fringe 1.8s ease-in-out infinite; }
  .cf-sheer { left: -40px; right: -40px; }
  @keyframes cf-gust {
    0%, 100% { transform: skewX(0) scaleX(1); }
    22% { transform: skewX(-2.8deg) scaleX(1.07); }
    38% { transform: skewX(-1deg) scaleX(1.02); }
    55% { transform: skewX(-3.6deg) scaleX(1.1); }
    78% { transform: skewX(.8deg) scaleX(.98); }
  }
  @keyframes cf-sheer { 0%, 100% { transform: translateX(0) skewX(0); } 50% { transform: translateX(22px) skewX(2deg); } }
  @keyframes cf-sway { 0%, 100% { translate: 0 0; rotate: 0deg; } 35% { translate: 10px -3px; rotate: -3deg; } 70% { translate: -3px 1px; rotate: 1.5deg; } }
  @keyframes cf-fringe { 0%, 100% { transform: skewX(0); } 50% { transform: skewX(14deg); } }

  @media (prefers-reduced-motion: reduce) {
    .cf-assembly, .cf-scrim, .cf-card, .cf-fabric, .cf-tassel, .cf-wind, .cf-sheer, .cf-tieback, .cf-valance-trim::after { animation: none !important; transition: none !important; }
    .cf-card { opacity: 1; }
    .cf-overlay .cf-wind { filter: none !important; }
  }

  .cf-cords{right:12px;gap:12px;max-width:calc(100% - 24px)}
  .cf-cords .cf-tassel{width:22px;height:42px}
  .cf-cords .cf-label{white-space:normal;text-align:center;max-width:145px;padding:5px 9px;background:linear-gradient(145deg,#fff,#d7efeb);border:1px solid #fff;line-height:1.2}
  .cf-cords .cf-cord:hover .cf-label{background:#fff;box-shadow:0 0 14px #9cf5e1}
  .cf-overlay{z-index:10000}
  .cf-scrim{backdrop-filter:blur(9px)}
  .cf-assembly{inset:3vh 0;max-height:94vh}
  .cf-drape{padding:18px 0 24px;background:transparent}
  .cf-card{box-sizing:border-box;width:80vw;max-width:none;height:100%;border:1px solid #fff;border-radius:24px;background:linear-gradient(145deg,#fff,#eaf5f2);box-shadow:0 20px 70px #002c2c66}
  .cf-card-head{padding:22px 28px 16px;border-bottom:1px solid #d3e7e3}
  .cf-body{min-height:0;flex:1;overscroll-behavior:contain;padding:20px 28px}
  .cf-panel{width:50%;transition:translate .85s cubic-bezier(.2,.8,.2,1)}
  .cf-overlay.is-open .cf-panel-left{translate:-82% 0}
  .cf-overlay.is-open .cf-panel-right{translate:82% 0}
  .cf-overlay.is-open .cf-card{animation:cf-rise .45s .45s both}
  .cf-valance{height:38px;background-color:#075c55}
  .cf-valance-trim::after{height:10px}
  .cf-cord-inside{right:1vw;top:8px}
  .cf-search{display:grid;gap:7px;margin-bottom:18px;font-weight:700;font-size:13px}
  .cf-search input{box-sizing:border-box;width:100%;padding:12px 15px;border:1px solid #bdd9d4;border-radius:12px;background:#fff;color:#123d3b;font:inherit}
  .cf-rules li,.cf-tool-section{box-shadow:3px 5px 12px #164e4810;border-radius:16px;padding:18px}
  .cf-close{display:grid;place-items:center}
  @media(max-width:640px){.cf-card{width:94vw}.cf-card-head,.cf-body{padding:14px}.cf-cord-inside{display:none}.cf-title{font-size:19px}.cf-cords .cf-label{max-width:115px;font-size:10px}}
  @media(prefers-reduced-motion:reduce){.cf-overlay.is-open .cf-card,.cf-panel{animation:none!important;transition:none!important}}

  /* Heavy velvet stage curtain: layered folds, stitched edges and brass hardware. */
  .cf-assembly{inset:2vh 0;max-height:96vh;transition:transform .75s cubic-bezier(.55,0,.6,1)}
  .cf-overlay.is-open .cf-assembly{transition:transform .45s cubic-bezier(.2,.8,.3,1)}
  .cf-overlay{transition:visibility 0s .8s}
  .cf-rod,.cf-cords::before{background:linear-gradient(180deg,#fff4d1 0%,#c9a45d 24%,#75501e 49%,#e9c989 65%,#604018 100%);box-shadow:0 5px 12px #001b18aa}
  .cf-finial{background:radial-gradient(circle at 30% 22%,#fff5d6,#c9a45d 36%,#78501e 72%,#39250d)}
  .cf-valance{height:52px;background:linear-gradient(180deg,#001d19aa,transparent 35%,#001b19bb),repeating-linear-gradient(90deg,#052d28 0%,#0b5448 2%,#237d6c 3.5%,#0b493e 5%,#032720 7%);border-radius:0 0 45% 45% / 0 0 18% 18%}
  .cf-valance-trim{height:7px;background:linear-gradient(#fff0c1,#b38a44,#66451c)}
  .cf-valance-trim::after{height:13px;background:repeating-linear-gradient(90deg,#d8b56d 0 2px,#795222 2px 3px,#f4d99a 3px 4px,transparent 4px 6px)}
  .cf-panel{z-index:5;width:51%;transition:translate 1.25s cubic-bezier(.42,0,.18,1);filter:drop-shadow(8px 8px 12px #001b19aa)}
  .cf-overlay.is-open .cf-panel-left{translate:-84% 0}
  .cf-overlay.is-open .cf-panel-right{translate:84% 0}
  .cf-fabric{clip-path:none;border-radius:0 0 4px 4px;background:radial-gradient(ellipse at 65% 25%,#75c4a42b,transparent 65%),linear-gradient(180deg,#001b19aa,transparent 22%,#001b1922 70%,#001b19aa),repeating-linear-gradient(90deg,#031e1b 0%,#083c33 1.4%,#196653 3%,#358b73 4.2%,#206d59 5.1%,#0a3d33 7%,#031e1b 9%);background-size:100% 100%;border-right:3px solid #a47c42;box-shadow:inset -12px 0 18px #001c18aa}
  .cf-fabric::after{opacity:.25;mix-blend-mode:overlay}
  .cf-fabric::before{background:repeating-linear-gradient(0deg,transparent 0 4px,#e6c48c66 4px 5px,transparent 5px 8px);inset:0 3px 0 auto;width:3px}
  .cf-tieback{left:auto;right:4%;top:56%;transform:scale(.72);transform-origin:right center}
  .cf-overlay.is-open .cf-wind{filter:none;animation:cf-velvet-settle 3.8s ease-in-out infinite}
  .cf-overlay.is-open .cf-fabric{animation:none}
  .cf-overlay.is-open .cf-sheer{animation:none}
  .cf-sheer{background:radial-gradient(ellipse at 50% 0%,#d7f3e52b,transparent 70%)}
  .cf-overlay.is-open .cf-card{animation:cf-rise .5s .55s both}
  .cf-card{width:80vw}
  .cf-rope{background:repeating-linear-gradient(145deg,#f4dfaa 0 3px,#96703c 3px 5px,#e2c78a 5px 7px,#476e61 7px 9px);box-shadow:2px 1px 4px #001c18aa}
  .cf-tassel{filter:drop-shadow(2px 5px 3px #001b1988)}
  @keyframes cf-velvet-settle{0%,100%{transform:skewX(0)}50%{transform:skewX(.45deg) scaleX(1.015)}}
  @media(max-width:640px){.cf-card{width:94vw}.cf-overlay.is-open .cf-panel-left{translate:-96% 0}.cf-overlay.is-open .cf-panel-right{translate:96% 0}.cf-valance{height:32px}}
  @media(prefers-reduced-motion:reduce){.cf-overlay,.cf-assembly,.cf-panel,.cf-overlay.is-open .cf-assembly,.cf-overlay.is-open .cf-wind,.cf-overlay.is-open .cf-card{animation:none!important;transition:none!important}.cf-card{opacity:1}}

  .cf-cords .cf-label{white-space:normal;overflow:visible;text-overflow:clip;flex-shrink:0}
  .cf-cords .cf-cord:last-child .cf-label{width:max-content;max-width:none;font-size:10px;line-height:1.35;padding:5px 8px;text-align:center}

  .cf-discovery{display:flex;align-items:center;justify-content:center;gap:4px;margin-top:5px;padding:4px 7px;border-radius:8px;background:#fff3d1;color:#654514;font:700 10px system-ui,sans-serif;white-space:nowrap;box-shadow:0 2px 8px #001b1940;pointer-events:none}
  .cf-discovery svg{animation:cf-point 1.4s ease-in-out 5}
  .cf-cords .cf-label{animation:cf-label-glow 2s ease-in-out 4}
  @keyframes cf-point{0%,100%{transform:translateY(2px)}50%{transform:translateY(-3px)}}
  @keyframes cf-label-glow{0%,100%{box-shadow:0 2px 8px #001b1940}50%{box-shadow:0 0 0 3px #f5d58b88,0 0 14px #ffe6a6}}
  @media(prefers-reduced-motion:reduce){.cf-discovery svg,.cf-cords .cf-label{animation:none!important}}

  .cf-discovery.is-ready{background:#d5f5df;color:#155d38}.cf-cord.is-drag{cursor:grabbing}.cf-cord.is-drag .cf-discovery svg{animation:none}.cf-cord.is-drag .cf-label{animation:none}

.cf-cord-area{position:relative;z-index:6;width:100%;max-width:440px;flex:none;padding:0 8px 4px;isolation:isolate}
.cf-cord-area .cf-cords{position:relative;inset:auto;max-width:none;display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:0;align-items:start}
.cf-cord-area .cf-cords::before{left:0;right:0;height:6px}
.cf-cord-area .cf-cord{min-width:0;padding-top:3px}
.cf-cord-area .cf-cord .cf-label{width:100%;max-width:none;min-height:34px;display:grid;place-content:center;line-height:1.25;font-size:11px;padding:4px;white-space:normal;overflow-wrap:anywhere}
.cf-cord-area .cf-discovery{background:transparent;box-shadow:none;color:#e6bd70;padding:0;margin-top:3px;min-height:16px}
.cf-cord-area .cf-discovery.is-ready{color:#15613c;background:#d5f5df}
.cf-common-hint{margin:2px 0 0;text-align:center;font:600 11px system-ui;color:#365d54;background:#f2faf5;border-radius:8px;padding:4px 6px}
.cf-cord-area .cf-cords .cf-label{animation:none}

.cf-cord-area{box-sizing:border-box;padding:8px 12px 10px;border-radius:16px;background:#103e2d;flex:0 0 auto;max-width:440px}
.cf-cord-area .cf-cords{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}
.cf-cord-area .cf-cord{min-height:86px}
.cf-cord-area .cf-tassel{height:30px;width:18px}
.cf-cord-area .cf-cord .cf-label{box-sizing:border-box;min-height:34px;font-size:12px;overflow-wrap:normal;word-break:normal}
.cf-cord-area .cf-discovery{position:absolute;top:100%;z-index:8;background:#fff3d1;color:#654514;padding:3px 6px}
.cf-common-hint{background:none;color:#e4f4ed;font-size:11px;padding:3px;margin-top:5px}
.cf-cord-area .cf-cord:focus-visible{outline:2px solid #e6bd70;outline-offset:3px}

/* Lightweight hanging pulls, in normal document flow. */
.cf-cord-area{background:none;border-radius:0;padding:0 4px 2px;max-width:380px}
.cf-cord-area .cf-cords{gap:18px;padding:0 6px}
.cf-cord-area .cf-cords::before{left:12px;right:12px;height:4px;border-radius:8px;background:linear-gradient(#fff2c9,#bd9450,#735022)}
.cf-cord-area .cf-cord{min-height:92px;padding-top:2px}
.cf-cord-area .cf-rope{width:5px}
.cf-cord-area .cf-tassel{width:25px;height:43px}
.cf-cord-area .cf-cord .cf-label{width:100%;min-height:34px;padding:4px 2px;background:transparent;border:0;box-shadow:none;color:#174b43;font-size:12px;line-height:1.35}
.lg-christmas .cf-cord-area .cf-cord .cf-label{color:#fff6dc;text-shadow:0 1px 3px #09271e}
.cf-cord-area .cf-cord:hover .cf-label{background:transparent;box-shadow:none;text-decoration:underline;text-underline-offset:3px}
.cf-cord-area .cf-common-hint{color:#365d54;background:none;font-size:11px}
.lg-christmas .cf-cord-area .cf-common-hint{color:#e4f4ed}
.cf-cord-area .cf-discovery{top:auto;bottom:0;transform:translateY(100%);white-space:normal;text-align:center}

.cf-cord-area,.cf-cord-area .cf-cords{background:transparent!important;box-shadow:none!important;border:0!important}
.cf-cord-area .cf-cords::before,.cf-cord-area .cf-cords::after{display:none!important;content:none!important}
.cf-cord-area{padding-top:0;margin-top:0}
.cf-cord-area .cf-cord{padding-top:0}

/* Accessible contrast for the hanging cord labels in every theme. */
#root .lg-root .cf-cord-area .cf-cord .cf-label,
#root .lg-root .cf-cord-area .cf-cord:hover .cf-label {
  color:#104b43!important;
  background:#f5fbf8!important;
  text-shadow:none!important;
  font-size:12px!important;
  font-weight:700;
  line-height:1.4;
  white-space:normal;
  overflow:visible;
  text-align:center;
  padding:6px 8px;
  height:auto;
}

  .cf-pills{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
  .cf-pill{display:flex;align-items:center;justify-content:center;gap:7px;border-radius:12px;min-height:44px;padding:8px;font-size:13px}
  .cf-pill[data-service="transport-administratif"][aria-pressed="true"]{background:#176b60;color:#fff;border-color:#176b60}
  .cf-pill[data-service="transport-nuit"][aria-pressed="true"]{background:#172e49;color:#fff;border-color:#172e49}
  .cf-fabric{background:radial-gradient(ellipse at 35% 20%,#b4e6c826,transparent 65%),linear-gradient(180deg,#001710bb,transparent 20%,#00171033 70%,#00171099),repeating-linear-gradient(91deg,#021b16 0%,#06382d 1.2%,#155b48 2.8%,#39836b 4%,#23634e 4.8%,#0a392e 6.4%,#021b16 8.5%);border-right:2px solid #bd985a;box-shadow:inset -10px 0 20px #001710bb}
  .cf-fabric::after{background-image:repeating-linear-gradient(0deg,#ffffff08 0 1px,transparent 1px 3px),repeating-linear-gradient(90deg,#00000015 0 1px,transparent 1px 3px);opacity:.65}
  .cf-panel{transition:translate .95s cubic-bezier(.45,.02,.2,1)}
  .cf-overlay.is-open .cf-wind,.cf-overlay.is-open .cf-tieback,.cf-overlay.is-open .cf-valance-trim::after{animation:none}
  .cf-overlay.is-open .cf-card{animation:cf-rise .35s .4s both}
  @media(max-width:760px){.cf-pills{grid-template-columns:repeat(2,minmax(0,1fr))}}
  @media(prefers-reduced-motion:reduce){.cf-panel,.cf-overlay.is-open .cf-card{transition:none!important;animation:none!important}.cf-card{opacity:1}}
`;