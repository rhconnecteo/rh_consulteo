import { useEffect, useState } from "react";
import Icon from "../../shared/Icon.jsx";

/* Slogans qui tournent toutes les 4,5 s, un jeu par service.
   service="sante"   -> Consultation
   service="cantine" -> Cantine
   variant="strip"   -> bandeau coloré sous le choix du service (défaut)
   variant="banner"  -> texte du bandeau Cantine (titre + slogan) */
const SLOGANS = {
  transport: [
    "Votre QR Code personnel : pensez à le présenter à chaque trajet.",
    "Transport de nuit : vérifiez votre liste de remisage et demandez un rajout avant 15h.",
    "Un changement d’adresse ? Informez le RH et les planificateurs.",
  ],
  sante: [
    "Ton manager n’est pas devin : préviens-le avant ta consultation !",
    "Carte OSTIE + bulletin signé et cacheté : le duo gagnant !",
    "Un justificatif transmis à temps, c’est une absence réglée sans stress.",
    "Le billet de consultation n’est pas un souvenir : rapporte-le au RH !",
    "Ta santé d’abord : consulte, repose-toi, le RH s’occupe du reste.",
    "Un petit message au RH aujourd’hui évite un grand casse-tête demain.",
    "Repos prolongé ? Un justificatif de plus et tout est en règle.",
    "Prends soin de toi, nous prenons soin du dossier !",
  ],
  cantine: [
    "Vendredi midi, c’est la deadline… même ton estomac le sait !",
    "Le menu n’attend pas, toi non plus : clique avant que ça refroidisse !",
    "Sois gentil, commande maintenant.",
    "Un clic aujourd’hui, un festin demain, c’est la magie de la cantine !",
    "Les premiers servis ont le sourire, les retardataires ont des soupirs.",
    "Pas de commande, pas de repas : même Google ne pourra pas t’aider !, On plaisante, mais faites votre choix avant vendredi midi !",
  ],
};

export default function ServiceSlogans({ service = "sante", variant = "strip" }) {
  return <SloganRotator key={service} service={service} variant={variant} />;
}

function SloganRotator({ service, variant }) {
  const list = SLOGANS[service] || SLOGANS.sante;
  const [i, setI] = useState(() => Math.floor(Math.random() * list.length));

  useEffect(() => {
    const id = setInterval(() => setI((n) => (n + 1) % list.length), 4500);
    return () => clearInterval(id);
  }, [list.length]);

  const text = list[i % list.length];

  return (
    <>
      <style>{`
        @keyframes ss-swap { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
        .ss-text { animation: ss-swap .45s ease both; }
        .ss-strip { display: flex; align-items: center; gap: 12px; min-height: 58px; padding: 12px 16px; border: 1.5px solid; border-radius: 14px; font-size: 15px; font-weight: 700; line-height: 1.35; }
        .ss-strip[data-service="sante"] { background: #E3F7F5; border-color: #0ABAB5; color: #055C5A; }
        .ss-strip[data-service="cantine"] { background: #FFF6DC; border-color: #F59E0B; color: #8A4B08; }
        .ss-strip[data-service="transport"] { background: #EFF6FF; border-color: #93C5FD; color: #1E40AF; }
        .ss-icon { display: inline-flex; flex: 0 0 auto; }
        .ss-banner-eyebrow { display: inline-flex; align-items: center; gap: 6px; }
        .ss-banner-text { min-height: 3.6em; }
        @media (prefers-reduced-motion: reduce) { .ss-text { animation: none; } }
      `}</style>

      {variant === "banner" ? (
        <>
          <span className="lg-cantine-choice-eyebrow ss-banner-eyebrow">
            <Icon name="cantine" size={14} />
            LE MENU DE LA SEMAINE VOUS ATTEND !
          </span>
          <strong className="ss-text ss-banner-text" key={`${service}-${i}`} aria-live="polite">{text}</strong>
        </>
      ) : (
        <div className="ss-strip" data-service={service}>
          <span className="ss-icon">
            {service === "transport" ? <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="4" y="3" width="16" height="16" rx="3"/><path d="M4 11h16M8 19v2m8-2v2M8 15h1m6 0h1"/></svg> : <Icon name={service === "cantine" ? "cantine" : "medical"} size={22} />}
          </span>
          <span className="ss-text" key={`${service}-${i}`} aria-live="polite">{text}</span>
        </div>
      )}
    </>
  );
}