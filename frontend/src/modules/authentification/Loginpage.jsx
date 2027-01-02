import { createPortal } from "react-dom";
import SpiderCursor from "./SpiderCursor.jsx";
import ServiceSlogans from "./ServiceSlogans.jsx";
import { memo, useEffect, useRef, useState } from "react";
import { CONSULTEO_LOGO_BASE64 } from "../../assets/consulteoLogo.js";

import CantineBanner from "./CantineBanner.jsx";
import RhInformation from "../information_rh/RhInformation.jsx";

import { SHINE_CSS } from "./loginShine.js";
import CurtainFaq from "./CurtainFaq.jsx";
import { TRANSPORT_GUIDES } from "./transportGuides.js";

/* ---------- Palette bleu Tiffany + ambre (cantine) ---------- */
const TF = "#0ABAB5";
const TF_DARK = "#078A86";
const TF_DEEP = "#055C5A";
const TF_PALE = "#E3F7F5";
const AMBER = "#F59E0B";
const AMBER_LIGHT = "#FBC95A";
const AMBER_DEEP = "#8A4B08";

/* ---------- Icônes (SVG en ligne, aucune dépendance) ---------- */
const Icon = ({ children, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const UserIcon = () => <Icon><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" /></Icon>;
const LockIcon = () => <Icon><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></Icon>;
const EyeIcon = () => <Icon><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></Icon>;
const EyeOffIcon = () => (
  <Icon>
    <path d="M3 3l18 18" />
    <path d="M10.6 5.1A9.9 9.9 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1" />
    <path d="M6.6 6.6A16.8 16.8 0 0 0 2 12s3.6 7 10 7a9.8 9.8 0 0 0 4.4-1" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
  </Icon>
);
const ArrowIcon = () => <Icon size={18}><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></Icon>;
const AlertIcon = () => <Icon size={18}><circle cx="12" cy="12" r="9" /><path d="M12 8v5" /><path d="M12 16.5v.01" /></Icon>;
const TicketIcon = () => <Icon size={22}><path d="M3 9a2 2 0 0 0 0 6v3a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-3a2 2 0 0 1 0-6V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z" /><path d="M14 5v14" strokeDasharray="2 3" /></Icon>;
const BedIcon = () => <Icon size={22}><path d="M3 18V6" /><path d="M3 14h18v4" /><path d="M21 14v-2a3 3 0 0 0-3-3h-7v5" /><circle cx="7" cy="11" r="1.8" /></Icon>;
const CrossIcon = ({ size = 26 }) => <Icon size={size}><path d="M12 5v14M5 12h14" strokeWidth="3" /></Icon>;
const ForkIcon = ({ size = 26 }) => <Icon size={size}><path d="M7 3v8a2 2 0 0 0 2 2v8" /><path d="M7 3v6M11 3v6M9 13V3" /><path d="M17 21V3c-2.4 1.5-3.6 4.3-3.6 8H17" /></Icon>;
const ClipboardIcon = () => <Icon size={22}><rect x="6" y="4" width="12" height="17" rx="2" /><path d="M9 4h6v3H9z" /><path d="M9 12l2 2 4-4" /></Icon>;
const UserPlusIcon = () => <Icon size={22}><circle cx="10" cy="8" r="4" /><path d="M3 21c0-4 3-7 7-7" /><path d="M18 14v6M15 17h6" /></Icon>;
const PlusCircleIcon = () => <Icon size={22}><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></Icon>;

/* ---------- Contenu : service Consulteo (santé) ---------- */
const GUIDES = [
  {
    id: "consultation",
    icon: <TicketIcon />,
    title: "Règlement de consultation",
    summary: "Les démarches à suivre avant et après une consultation.",
    rules: [
      "Tout collaborateur souhaitant se rendre à une consultation médicale pendant ses heures de travail doit, sauf urgence, en informer préalablement son manager et respecter les modalités internes d’autorisation ou d’organisation de l’absence.",
      "Le collaborateur doit se munir de son bulletin de consultation et de sa carte OSTIE, dûment signés et cachetés.",
      "À son retour, il doit transmettre le justificatif de consultation au service RH afin de permettre la vérification des horaires et la régularisation de son absence.",
      "Toute absence liée à une consultation médicale doit être justifiée par le document approprié, notamment le billet de consultation ou un certificat médical délivré par l’OSTIE.",
      "Lorsqu’un médecin prescrit un repos médical, le collaborateur doit informer son manager et transmettre le justificatif au service RH dans les meilleurs délais.",
      "Toute prolongation du repos médical doit également être communiquée et justifiée.",
      "En cas d’impossibilité de transmettre le justificatif dans les délais habituels, le collaborateur doit en informer le service concerné et communiquer le document dès que possible.",
      "En cas d’urgence médicale, le collaborateur doit prioritairement prendre les mesures nécessaires à sa prise en charge et informer son manager dès que sa situation le permet.",
    ],
    faqs: [
      ["Qui dois-je prévenir avant une consultation ?", "Votre manager, sauf en cas d’urgence."],
      ["Quels documents dois-je apporter ?", "Votre bulletin de consultation et votre carte OSTIE, dûment signés et cachetés."],
      ["Quel justificatif transmettre après la consultation ?", "Le billet de consultation ou, le cas échéant, un certificat médical délivré par l’OSTIE."],
      ["Que faire si un repos médical est prescrit ?", "Informez votre manager et transmettez le justificatif au service RH dans les meilleurs délais."],
      ["Que faire si je ne peux pas transmettre le justificatif dans les délais ?", "Informez le service concerné et communiquez le document dès que possible."],
    ],
  },
  {
    id: "hospitalisation",
    icon: <BedIcon />,
    title: "Hospitalisation et arrêt de travail",
    summary: "Informer votre manager et le RH.",
    rules: [
      "En cas d’hospitalisation, informez votre manager et le RH dès que possible.",
      "Transmettez un justificatif couvrant la période d’hospitalisation ainsi que les éventuels jours de repos prescrits après la sortie au RH et par le canal habituel. Évitez de partager des informations médicales dans un canal non sécurisé.",
      "Le RH vous informera de la date de la visite médicale de reprise lorsque celle-ci est requise.",
      "Lorsqu’une visite médicale de reprise est requise, vous devez vous présenter à la date communiquée par le service chargé de la santé au travail.",
      "En cas d’empêchement ou de report du rendez-vous, informez le service concerné afin de convenir des modalités de suivi et de reprise adaptées à votre situation.",
    ],
    faqs: [
      ["Qui dois-je prévenir ?", "Votre manager et le RH."],
      ["Quand les prévenir ?", "Dès que possible, ou demandez à un proche de les informer si vous ne le pouvez pas."],
      ["Quelles informations communiquer ?", "La pièce justificative médicale mentionnant votre absence."],
      ["À qui poser une question sur mon absence ?", "Contactez le RH et votre manager."],
      ["Mon hospitalisation est prolongée. Que dois-je faire ?", "Informez le RH dès que possible et transmettez le justificatif couvrant la prolongation de votre absence. Si un nouveau repos médical vous est prescrit, communiquez le document correspondant."],
      ["Que dois-je faire si mon repos de convalescence est prolongé ?", "Informez votre manager et le RH puis transmettez le nouveau justificatif médical dès que possible afin que votre absence soit mise à jour."],
      ["Que faire si je ne peux pas transmettre mon justificatif dans les délais ?", "Informez votre manager et le RH de votre situation dans les meilleurs délais. Transmettez le justificatif dès que possible et précisez, si nécessaire, la date à laquelle vous pourrez le fournir."],
      ["Contacts utiles", "Pour toute question relative à votre absence, à votre hospitalisation ou à votre reprise du travail, rapprochez-vous de votre manager pour l’information relative à votre absence, du service RH pour les démarches administratives ou du service chargé de la santé au travail pour les visites médicales et les questions liées à la reprise."],
    ],
  },
  {
    id: "accident-travail",
    icon: <AlertIcon />,
    title: "Accident de travail",
    summary: "Signaler rapidement l’accident et suivre les formalités.",
    rules: [
      "Un accident de travail est un événement soudain survenu dans le cadre du travail et ayant entraîné une atteinte à la santé physique ou psychologique du collaborateur.",
      "Le collaborateur doit signaler l’accident sans délai à son manager et au service RH.",
      "Le RH assure les formalités de déclaration conformément aux obligations légales dans les 48 heures auprès de la CNAPS.",
      "Veuillez vous munir des feuillets A, B et C ainsi que de la carte d’accidenté, à récupérer auprès de votre RH ou du HSE, pour les faire compléter auprès de l’OSTIE ou de la structure qui a assuré les soins.",
    ],
    faqs: [
      ["Où dois-je me rendre pour recevoir des soins ?", "En fonction de la gravité de la situation, vous serez orienté vers une structure de soins adaptée, notamment l’OSTIE si elle est appropriée et accessible. En cas d’urgence, rendez-vous dans la structure capable d’assurer les soins nécessaires sans attendre."],
      ["Que faire si le médecin prescrit un repos médical après l’accident ?", "Informez votre manager et le HSE, puis transmettez le justificatif de repos médical selon la procédure interne. Toute prolongation doit également être communiquée."],
      ["Que faire si je n’ai pas pu signaler l’accident immédiatement ?", "Informez votre manager et le HSE dès que possible. Expliquez les circonstances du retard et transmettez les éléments disponibles. Un signalement tardif ne doit pas conduire à renoncer à déclarer l’événement."],
    ],
  },
];

/* ---------- Contenu : service Cantine ----------
   Les passages entre crochets [ ... ] sont à remplacer par vos règles réelles. */
const CANTINE_GUIDES = [
  {
    id: "cantine-verification",
    icon: <ClipboardIcon />,
    title: "Vérification des commandes",
    summary: "Contrôlez vos commandes du mois avant la facturation.",
    rules: [
      "Les commandes du mois sont consultables dans l’espace Cantine, avec les repas commandés et les repas consommés.",
      "Le collaborateur ou son manager compare ces données et signale tout écart avant le [DATE LIMITE].",
      "Au-delà de ce délai, la facturation du mois est considérée comme validée.",
      "Les écarts signalés sont analysés par le RH, qui informe le demandeur de la suite donnée.",
    ],
    faqs: [
      ["Comment vérifier mes commandes ?", "Dans l’espace Cantine, ouvrez « Vérification des commandes » : comparez les repas commandés et les repas consommés du mois, puis signalez tout écart avant le [DATE LIMITE]."],
      ["Jusqu’à quand puis-je signaler une erreur ?", "Les écarts doivent être signalés dans les [X] jours suivant la fin du mois. Passé ce délai, la facturation est considérée comme validée."],
    ],
  },
  {
    id: "cantine-attribution",
    icon: <UserPlusIcon />,
    title: "Demande d’attribution",
    summary: "Demandez l’accès à la cantine pour un collaborateur.",
    rules: [
      "Tout collaborateur éligible selon [CRITÈRES D’ÉLIGIBILITÉ] peut bénéficier de la cantine.",
      "La demande est faite par le collaborateur, son manager ou le RH, avec le matricule, l’entité, la date de début souhaitée et la formule de repas.",
      "Le RH traite la demande sous [X] jours ouvrés et informe le demandeur de sa décision.",
    ],
    faqs: [
      ["Qui peut demander une attribution ?", "Tout collaborateur éligible selon [CRITÈRES D’ÉLIGIBILITÉ]. La demande est faite par le collaborateur, son manager ou le RH."],
      ["Quelles informations fournir pour une demande d’attribution ?", "Le matricule, l’entité, la date de début souhaitée et la formule de repas. Une demande incomplète sera renvoyée pour complément."],
      ["Quel est le délai de traitement d’une attribution ?", "Comptez [X] jours ouvrés. Vous êtes informé de la décision dès que le RH a validé ou refusé la demande."],
    ],
  },
  {
    id: "cantine-rajout",
    icon: <PlusCircleIcon />,
    title: "Demande de rajout",
    summary: "Ajoutez un repas ou un jour de présence à une commande.",
    rules: [
      "Indiquez la date concernée, le nombre de repas à ajouter et le motif de la demande.",
      "La demande doit être envoyée avant [HEURE LIMITE] la veille du repas concerné.",
      "Le RH valide ou refuse la demande ; en cas de refus, le motif est communiqué au demandeur.",
    ],
    faqs: [
      ["Comment demander un rajout de repas ?", "Choisissez « Demande de rajout », indiquez la date, le nombre de repas et le motif. La demande doit être envoyée avant [HEURE LIMITE] la veille."],
      ["Que faire si ma demande est refusée ?", "Le motif du refus s’affiche dans le suivi de votre demande. Vous pouvez la corriger et la renvoyer, ou contacter le RH."],
    ],
  },
];

/* ---------- Services affichés sur la page ---------- */
const withService = (list, service) => list.map((g) => ({ ...g, service }));

const SERVICES = {
  transport: {
    id: "transport",
    name: "Transport",
    description: "Transport de nuit et horaire administratif",
    icon: <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="4" y="3" width="16" height="16" rx="3"/><path d="M4 11h16M8 19v2m8-2v2M8 15h1m6 0h1"/></svg>,
    infoTitle: "Informations transport",
    guides: withService(TRANSPORT_GUIDES, "transport"),
    colors: [{ bg: "#DBEAFE", fg: "#1D4ED8", line: "#BFD7FB" }],
  },
  sante: {
    id: "sante",
    name: "Consultation",
    description: "Rendez-vous médicaux, validation et suivi des retours",
    icon: <CrossIcon />,
    infoTitle: "À savoir avant de vous connecter",
    guides: withService(GUIDES, "sante"),
    // pastilles numérotées : teal, bleu, rose
    colors: [
      { bg: "#DDF3EE", fg: "#0B6B63", line: "#BFE6DE" },
      { bg: "#DBEAFE", fg: "#1D4ED8", line: "#BFD7FB" },
      { bg: "#FCE7F3", fg: "#BE185D", line: "#F6CBE3" },
    ],
  },
  cantine: {
    id: "cantine",
    name: "Cantine",
    description: "Vérification des commandes, attributions et rajouts",
    icon: <ForkIcon />,
    infoTitle: "À savoir avant de demander à la cantine",
    guides: withService(CANTINE_GUIDES, "cantine"),
    // pastilles numérotées : ambre, orange, vert
    colors: [
      { bg: "#FDEBC2", fg: "#8A4B08", line: "#F6D88F" },
      { bg: "#FFE0D1", fg: "#C2410C", line: "#FAC3A8" },
      { bg: "#ECF7C8", fg: "#4D6B0A", line: "#D3E79A" },
    ],
  },
};

/* ---------- Styles ---------- */
const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@400;500;700&display=swap');

  html, body, #root { height: 100%; width: 100% !important; max-width: none !important; margin: 0 !important; padding: 0 !important; display: block !important; text-align: left !important; }
  body { overflow: hidden; }
  .lg-root *, .lg-root *::before, .lg-root *::after { box-sizing: border-box; }

  .lg-root { --lg-display: 'Bricolage Grotesque', 'Segoe UI', system-ui, sans-serif; --lg-clay-raised: 9px 10px 22px rgba(73,101,92,.13), -7px -7px 18px rgba(255,255,255,.92), inset 1px 1px 0 rgba(255,255,255,.8); --lg-clay-inset: inset 3px 3px 6px rgba(73,101,92,.1), inset -3px -3px 6px rgba(255,255,255,.88); height: 100dvh; min-height: 100vh; overflow: hidden; display: grid; grid-template-columns: minmax(0, 1fr) minmax(420px, 560px); font-family: 'DM Sans', 'Segoe UI', system-ui, -apple-system, sans-serif; color: #17383D; background: #EFF5F2; }

  @keyframes lg-rise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes lg-pop { from { opacity: 0; transform: translateY(12px) scale(.95); } to { opacity: 1; transform: translateY(0) scale(1); } }
  @keyframes lg-fade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes lg-spin { to { transform: rotate(360deg); } }
  @keyframes lg-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-18px); } }
  @keyframes lg-drift { 0%, 100% { transform: translate(0, 0); } 50% { transform: translate(16px, -12px); } }
  @keyframes lg-shine { from { transform: translateX(-120%); } to { transform: translateX(380%); } }
  @keyframes lg-pulse { 0%, 100% { box-shadow: 0 0 0 0 rgba(251,201,90,.55); } 60% { box-shadow: 0 0 0 10px rgba(251,201,90,0); } }

  /* ----- Côté gauche ----- */
  .lg-left { min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 24px; padding: clamp(24px, 3.2vw, 44px) clamp(24px, 4.4vw, 64px) 32px; background: radial-gradient(circle at 8% 4%, rgba(201,238,226,.5), transparent 29%), radial-gradient(circle at 94% 0%, rgba(221,232,255,.38), transparent 31%), #EFF5F2; }
  .lg-brand-row { display: flex; align-items: center; gap: 12px; animation: lg-rise .6s ease both; }
  .lg-brand-logo { display: block; width: 180px; max-height: 48px; flex: 0 0 auto; object-fit: contain; object-position: left center; }
  .lg-brand-sub { font-size: 13px; font-weight: 500; color: #3D5C58; border-left: 1px solid #B9D3CE; padding-left: 12px; }
  .lg-intro { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(300px, .85fr); align-items: center; gap: 20px; animation: lg-rise .6s .1s ease both; }
  .lg-intro-copy { display: grid; gap: 12px; min-width: 0; }
  .lg-headline { margin: 0; font-family: var(--lg-display); font-weight: 800; font-size: clamp(30px, 3.4vw, 50px); line-height: 1.08; letter-spacing: -1.2px; color: #08403B; }
  .lg-mark { background: linear-gradient(transparent 62%, #FBD982 62%); padding: 0 4px; }
  .lg-lead { margin: 0; max-width: 620px; font-size: 18px; line-height: 1.5; color: #3D5C58; }

  /* choix du service */
  .lg-services { display: flex; gap: 16px; animation: lg-rise .6s .2s ease both; }
  .lg-service { flex: 1; min-width: 0; display: flex; align-items: center; gap: 16px; padding: 18px; border: 2px solid transparent; border-radius: 18px; background: linear-gradient(145deg, #FBFDFC, #EFF6F2); color: inherit; font: inherit; text-align: left; cursor: pointer; box-shadow: var(--lg-clay-raised); transition: transform .2s ease, box-shadow .2s ease, background .2s ease, border-color .2s ease; }
  .lg-service:hover { transform: translateY(-2px); box-shadow: 11px 12px 24px rgba(73,101,92,.16), -7px -7px 18px rgba(255,255,255,.94), inset 1px 1px 0 rgba(255,255,255,.82); }
  .lg-service[data-service="sante"][aria-selected="true"] { background: linear-gradient(145deg, #FBFDFC, #E9F5F1); border-color: ${TF}; box-shadow: var(--lg-clay-raised), 0 0 0 2px rgba(10,186,181,.12); }
  .lg-service[data-service="cantine"][aria-selected="true"] { background: linear-gradient(145deg, #FFFCF2, #FFF4D8); border-color: ${AMBER}; box-shadow: 9px 10px 22px rgba(138,75,8,.12), -7px -7px 18px rgba(255,255,255,.92), inset 1px 1px 0 rgba(255,255,255,.85); }
  .lg-service-icon { flex: 0 0 auto; display: grid; place-items: center; width: 48px; height: 48px; border-radius: 14px; }
  .lg-service[data-service="sante"] .lg-service-icon { background: linear-gradient(135deg, ${TF_DEEP}, #14A89A); color: #fff; }
  .lg-service[data-service="cantine"] .lg-service-icon { background: linear-gradient(135deg, ${AMBER}, ${AMBER_LIGHT}); color: #08403B; }
  .lg-service-name { display: block; font-family: var(--lg-display); font-weight: 700; font-size: 19px; color: #08403B; }
  .lg-service-desc { display: block; margin-top: 2px; font-size: 14px; line-height: 1.35; color: #3D5C58; }
  .lg-rh-information { display: grid; grid-template-rows: auto minmax(0, 1fr) auto auto; align-content: start; justify-items: start; gap: 12px; min-width: 0; min-height: 190px; padding: 20px; border: 1.5px solid #BFE6DE; border-left: 6px solid ${TF}; border-radius: 18px; background: linear-gradient(145deg, #FBFDFC 0%, #E9F5F1 100%); box-shadow: var(--lg-clay-raised); }
  .lg-rh-information-label { color: ${TF_DEEP}; font-size: 11px; font-weight: 800; letter-spacing: .13em; }
  .lg-rh-information-text { margin: 0; color: #08403B; font-size: 15px; line-height: 1.55; overflow-wrap: anywhere; white-space: pre-wrap; }
  .lg-rh-information-error { color: #8F1D14; font-size: 12px; }
  .lg-cantine-choice { display: grid; grid-template-columns: 92px minmax(0, 1fr) auto; align-items: center; gap: 12px 18px; min-width: 0; padding: 12px; overflow: hidden; border: 1.5px solid #E7B94F; border-left: 6px solid ${AMBER}; border-radius: 18px; background: linear-gradient(145deg, #FFFCF2 0%, #FFF4D8 100%); box-shadow: 9px 10px 22px rgba(138,75,8,.12), -7px -7px 18px rgba(255,255,255,.92), inset 1px 1px 0 rgba(255,255,255,.85); }
  .lg-cantine-choice-image { display: block; width: 92px; height: 112px; object-fit: cover; object-position: center; border-radius: 12px; }
  .lg-cantine-choice-copy { display: grid; align-content: center; justify-items: start; gap: 7px; min-width: 0; }
  .lg-cantine-choice-eyebrow { color: ${AMBER_DEEP}; font-size: 10px; font-weight: 800; letter-spacing: .13em; }
  .lg-cantine-choice strong { color: #08403B; font-family: var(--lg-display); font-size: clamp(16px, 1.55vw, 21px); line-height: 1.18; }
  .lg-cantine-choice p { margin: 0; color: #526963; font-size: 12px; line-height: 1.4; overflow-wrap: anywhere; }
  .lg-cantine-choice-cta { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 40px; margin-top: 2px; padding: 0 13px; border: 1px solid #0B4F4A; border-radius: 11px; background: linear-gradient(110deg, #08403B, #0B756B); color: #fff !important; font-size: 12px; font-weight: 800; text-decoration: none !important; box-shadow: 0 6px 14px rgba(8,64,59,.18); transition: transform .18s ease, box-shadow .18s ease, filter .18s ease; }
  .lg-cantine-choice-cta:hover { transform: translateY(-2px); filter: brightness(1.08); box-shadow: 0 10px 20px rgba(8,64,59,.25); }
  .lg-cantine-choice-empty { color: #6C6450 !important; font-size: 11px !important; }

  /* informations pratiques */
  .lg-guides { animation: lg-rise .6s .3s ease both; }
  .lg-guides-title { display: flex; align-items: center; gap: 14px; margin: 0 0 12px; color: #3D5C58; font-size: 12px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; }
  .lg-guides-title::after { content: ""; flex: 1; height: 1px; background: #BFD9D3; }
  .lg-guides-list { display: grid; gap: 12px; }
  .lg-guide { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 16px; padding: 14px 18px; border: 1px solid #DCE8E2; border-radius: 16px; background: linear-gradient(145deg, #FBFDFC, #EFF6F2); box-shadow: var(--lg-clay-raised); animation: lg-rise .55s ease both; transition: transform .2s ease, box-shadow .2s ease; }
  .lg-guide:hover { transform: translateY(-2px); box-shadow: 11px 12px 24px rgba(73,101,92,.16), -7px -7px 18px rgba(255,255,255,.94), inset 1px 1px 0 rgba(255,255,255,.82); }
  .lg-badge { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 12px; background: var(--bg); color: var(--fg); font-family: var(--lg-display); font-weight: 800; font-size: 17px; }
  .lg-guide-body { min-width: 0; }
  .lg-guide h3 { margin: 0; color: #08403B; font-family: var(--lg-display); font-size: 16px; font-weight: 700; line-height: 1.25; }
  .lg-guide-summary { margin: 2px 0 0; color: #3D5C58; font-size: 14px; line-height: 1.4; }
  .lg-guide-actions { display: flex; gap: 8px; }
  .lg-chip { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 40px; padding: 0 16px; border: 1.5px solid #0B4F4A; border-radius: 10px; background: #fff; color: #0B4F4A; font: inherit; font-size: 14px; font-weight: 700; white-space: nowrap; cursor: pointer; transition: background .15s ease, transform .15s ease, color .15s ease; }
  .lg-chip:hover { transform: translateY(-1px); background: ${TF_PALE}; }
  .lg-chip-solid { background: #0B4F4A; color: #fff; }
  .lg-chip-solid:hover { background: #08403B; }
  .lg-guide[data-service="cantine"] .lg-chip { border-color: #B45309; color: ${AMBER_DEEP}; }
  .lg-guide[data-service="cantine"] .lg-chip:hover { background: #FFF1CF; }
  .lg-guide[data-service="cantine"] .lg-chip-solid { background: #08403B; border-color: #08403B; color: #fff; }
  .lg-guide[data-service="cantine"] .lg-chip-solid:hover { background: #052B28; }
  .lg-faq-link { display: inline-flex; align-items: center; gap: 6px; margin-top: 14px; padding: 0; border: 0; background: none; color: ${TF_DARK}; font: inherit; font-size: 15px; font-weight: 700; text-decoration: underline; cursor: pointer; }
  .lg-faq-link svg { transition: transform .2s ease; }
  .lg-faq-link:hover svg { transform: translateX(4px); }
  .lg-chip:focus-visible, .lg-faq-link:focus-visible, .lg-service:focus-visible, .lg-modal-close:focus-visible, .lg-tab:focus-visible, .lg-q:focus-visible { outline: 3px solid ${AMBER}; outline-offset: 2px; }

  /* ----- Fenêtre d'information ----- */
  .lg-modal-backdrop { position: fixed; inset: 0; z-index: 30; display: grid; place-items: center; padding: 20px; background: rgba(3,36,36,.7); backdrop-filter: blur(4px); animation: lg-fade .2s ease both; }
  .lg-modal { width: min(660px, 100%); max-height: min(86vh, 800px); display: flex; flex-direction: column; border: 1px solid #DCE8E2; border-radius: 22px; background: linear-gradient(145deg, #FBFDFC, #EFF6F2); color: #17383D; box-shadow: var(--lg-clay-raised); overflow: hidden; animation: lg-pop .25s ease both; }
  .lg-modal-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 22px 24px 18px; background: linear-gradient(135deg, ${TF_DEEP}, ${TF_DARK}); }
  .lg-modal[data-service="cantine"] .lg-modal-top { background: linear-gradient(135deg, #6B3306, #B45309); }
  .lg-modal-top, .lg-modal-top h2, .lg-modal-top p { color: #fff; }
  .lg-modal-id { display: flex; align-items: center; gap: 14px; min-width: 0; }
  .lg-modal-icon { flex: 0 0 auto; display: grid; place-items: center; width: 46px; height: 46px; border-radius: 13px; background: rgba(255,255,255,.2); border: 1px solid rgba(255,255,255,.35); color: #fff; }
  .lg-modal h2 { margin: 0; font-family: var(--lg-display); font-size: 21px; line-height: 1.25; }
  .lg-modal-intro { margin: 3px 0 0; font-size: 14px; opacity: .92; }
  .lg-modal-close { display: grid; place-items: center; flex: 0 0 auto; width: 38px; height: 38px; border: 1px solid rgba(255,255,255,.45); border-radius: 11px; background: rgba(255,255,255,.12); color: #fff; cursor: pointer; transition: background .15s; }
  .lg-modal-close:hover { background: rgba(255,255,255,.25); }
  .lg-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin: 16px 24px 0; padding: 5px; border-radius: 14px; background: ${TF_PALE}; }
  .lg-modal[data-service="cantine"] .lg-tabs { background: #FFF1CF; }
  .lg-tab { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 42px; border: 0; border-radius: 10px; background: transparent; color: #3E6A68; font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; transition: background .15s, color .15s, box-shadow .15s; }
  .lg-tab:hover { color: ${TF_DARK}; }
  .lg-tab[aria-selected="true"] { background: #fff; color: ${TF_DARK}; box-shadow: 0 2px 10px rgba(7,138,134,.18); }
  .lg-modal[data-service="cantine"] .lg-tab[aria-selected="true"] { color: ${AMBER_DEEP}; box-shadow: 0 2px 10px rgba(245,158,11,.25); }
  .lg-modal-body { overflow-y: auto; padding: 18px 24px 24px; }
  .lg-modal-rules { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
  .lg-modal-rules li { display: flex; gap: 12px; align-items: flex-start; padding: 14px; border-radius: 13px; background: #F0FAF9; border: 1px solid #D9EFEC; color: #234E4D; font-size: 15px; line-height: 1.55; animation: lg-rise .3s ease both; }
  .lg-modal[data-service="cantine"] .lg-modal-rules li { background: #FFFAEB; border-color: #F6E3B0; color: #4A3512; }
  .lg-modal-rules li:nth-child(2) { animation-delay: .05s; }
  .lg-modal-rules li:nth-child(3) { animation-delay: .1s; }
  .lg-check { width: 22px; height: 22px; flex-shrink: 0; display: grid; place-items: center; border-radius: 50%; background: ${TF_DARK}; color: #fff; }
  .lg-modal[data-service="cantine"] .lg-check { background: #B45309; }
  .lg-modal-rules .lg-check { width: 24px; height: 24px; margin-top: 1px; }
  .lg-modal-faq { display: grid; gap: 9px; }
  .lg-item { border: 1px solid #D5E6E4; border-radius: 13px; background: #fff; overflow: hidden; transition: border-color .15s, box-shadow .15s; animation: lg-rise .3s ease both; }
  .lg-item.is-open { border-color: ${TF}; box-shadow: 0 6px 18px rgba(10,186,181,.14); }
  .lg-modal[data-service="cantine"] .lg-item.is-open { border-color: ${AMBER}; box-shadow: 0 6px 18px rgba(245,158,11,.16); }
  .lg-q { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; padding: 14px 16px; border: 0; background: transparent; color: #0F3D3E; font: inherit; font-size: 15px; font-weight: 700; text-align: left; cursor: pointer; }
  .lg-q:hover { background: #F6FCFB; }
  .lg-modal[data-service="cantine"] .lg-q:hover { background: #FFFBF0; }
  .lg-q svg { flex: 0 0 auto; color: ${TF_DARK}; transition: transform .2s ease; }
  .lg-modal[data-service="cantine"] .lg-q svg { color: #B45309; }
  .lg-item.is-open .lg-q svg { transform: rotate(180deg); }
  .lg-a { display: grid; grid-template-rows: 0fr; transition: grid-template-rows .25s ease; }
  .lg-item.is-open .lg-a { grid-template-rows: 1fr; }
  .lg-a > div { overflow: hidden; }
  .lg-a p { margin: 0; padding: 0 16px 16px; color: #3E6A68; font-size: 14.5px; line-height: 1.6; }
  .lg-modal[data-service="cantine"] .lg-a p { color: #5A4420; }

  /* ----- Côté droit : formulaire ----- */
  .lg-right { position: relative; min-height: 0; overflow: hidden; display: flex; align-items: center; justify-content: center; padding: clamp(24px, 4vw, 48px); background: radial-gradient(circle at 86% 12%, rgba(221,232,255,.62), transparent 34%), radial-gradient(circle at 12% 90%, rgba(201,238,226,.62), transparent 36%), #EFF5F2; }
  .lg-blob { position: absolute; border-radius: 50%; pointer-events: none; }
  .lg-blob-1 { top: -70px; right: -60px; width: 300px; height: 300px; background: rgba(221,232,255,.46); animation: lg-drift 9s ease-in-out infinite; }
  .lg-blob-2 { bottom: -60px; left: -50px; width: 240px; height: 240px; background: rgba(201,238,226,.5); animation: lg-float 6s ease-in-out infinite; }
  .lg-blob-3 { top: 150px; left: 36px; width: 70px; height: 70px; background: rgba(255,255,255,.55); animation: lg-drift 9s -3s ease-in-out infinite; }
  .lg-chip-float { position: absolute; display: grid; place-items: center; width: 52px; height: 52px; border-radius: 16px; pointer-events: none; animation: lg-float 6s ease-in-out infinite; }
  .lg-chip-float-1 { top: 96px; left: 70px; background: #fff; color: ${TF}; animation-delay: -2s; }
  .lg-chip-float-2 { bottom: 90px; right: 64px; background: ${AMBER_LIGHT}; color: #08403B; animation-delay: -4s; }
  .lg-chip-float-1::after { content: ""; position: absolute; inset: 0; border-radius: 16px; animation: lg-pulse 2.2s ease-out infinite; }
  .lg-card { position: relative; width: 100%; max-width: 440px; padding: clamp(24px, 3.2vw, 40px); border: 1px solid #DCE8E2; border-radius: 24px; background: linear-gradient(145deg, #FBFDFC, #EFF6F2); box-shadow: var(--lg-clay-raised); animation: lg-pop .7s .25s cubic-bezier(.2,.8,.2,1) both; }
  .lg-form { display: grid; gap: 20px; }
  .lg-pills { display: flex; flex-wrap: wrap; gap: 8px; }
  .lg-pill { display: inline-flex; align-items: center; gap: 6px; width: fit-content; padding: 5px 12px; border-radius: 999px; background: #DDF3EE; color: ${TF_DEEP}; font-size: 12px; font-weight: 700; }
  .lg-pill-amber { background: #FDEBC2; color: ${AMBER_DEEP}; }
  .lg-title { margin: 12px 0 0; font-family: var(--lg-display); font-size: 32px; font-weight: 800; letter-spacing: -.6px; color: #08403B; }
  .lg-sub { margin: 6px 0 0; color: #3D5C58; font-size: 15px; line-height: 1.45; }
  .lg-group { display: grid; gap: 8px; }
  .lg-label { font-size: 14px; font-weight: 700; color: #08403B; }
  .lg-field { display: flex; align-items: center; gap: 10px; height: 52px; padding: 0 8px 0 14px; border: 1px solid #D5E3DC; border-radius: 12px; background: linear-gradient(145deg, #EDF4F0, #FBFDFC); box-shadow: var(--lg-clay-inset); color: #7A9593; transition: border-color .15s, box-shadow .15s, background .15s; }
  .lg-field:hover { border-color: #7FB3AB; }
  .lg-field:focus-within { border-color: ${TF}; box-shadow: 0 0 0 4px rgba(10,186,181,.2); color: ${TF_DARK}; background: #FCFFFF; }
  .lg-field input { flex: 1; min-width: 0; height: 100%; border: 0; outline: 0; background: transparent; color: #08403B; font: inherit; font-size: 16px; }
  .lg-field input::placeholder { color: #8AA6A3; }
  .lg-eye { display: grid; place-items: center; padding: 8px; border: 0; border-radius: 9px; background: transparent; color: #557371; cursor: pointer; }
  .lg-eye:hover { background: ${TF_PALE}; color: ${TF_DARK}; }
  .lg-eye:focus-visible { outline: 2px solid ${TF}; }
  .lg-caps { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: #9A6200; }
  .lg-error { display: flex; align-items: flex-start; gap: 8px; padding: 11px 13px; border-radius: 11px; background: #FBE1DE; color: #8F1D14; font-size: 14px; line-height: 1.4; animation: lg-rise .25s ease both; }
  .lg-error svg { flex-shrink: 0; margin-top: 1px; }
  .lg-btn { position: relative; overflow: hidden; display: flex; align-items: center; justify-content: center; gap: 10px; height: 54px; border: 1px solid rgba(11,79,74,.3); border-radius: 14px; background: linear-gradient(145deg, #0F7379, #0B565D); color: #fff; font: inherit; font-size: 17px; font-weight: 700; cursor: pointer; box-shadow: 5px 7px 14px rgba(15,107,115,.2), -3px -3px 8px rgba(255,255,255,.8), inset 1px 1px 0 rgba(255,255,255,.2); transition: transform .15s, box-shadow .2s; }
  .lg-btn::after { content: ""; position: absolute; top: 0; bottom: 0; left: 0; width: 30%; background: linear-gradient(90deg, transparent, rgba(255,255,255,.4), transparent); transform: translateX(-120%); }
  .lg-btn:hover:not(:disabled) { transform: translateY(-2px); box-shadow: 0 12px 26px rgba(15,168,155,.45); }
  .lg-btn:hover:not(:disabled)::after { animation: lg-shine .9s ease; }
  .lg-btn svg { transition: transform .2s ease; }
  .lg-btn:hover:not(:disabled) svg { transform: translateX(5px); }
  .lg-btn:active:not(:disabled) { transform: translateY(0); }
  .lg-btn:focus-visible { outline: 3px solid rgba(10,186,181,.45); outline-offset: 2px; }
  .lg-btn:disabled { opacity: .85; cursor: wait; }
  .lg-spinner { width: 18px; height: 18px; border-radius: 50%; border: 2.5px solid rgba(255,255,255,.4); border-top-color: #fff; animation: lg-spin .7s linear infinite; }
  .lg-foot { margin: 0; text-align: center; font-size: 14px; line-height: 1.5; color: #3D5C58; }
  .lg-foot strong { color: #08403B; font-weight: 700; }
  .lg-divider { height: 1px; background: linear-gradient(90deg, transparent, #D5E6E4, transparent); border: 0; margin: 0; }

  @media (max-width: 900px) {
    body { overflow: auto; }
    .lg-root { height: auto; min-height: 100vh; overflow: visible; grid-template-columns: 1fr; }
    .lg-left { overflow: visible; }
    .lg-intro { grid-template-columns: minmax(0, 1.1fr) minmax(280px, .9fr); }
    .lg-right { padding: 40px 20px; }
    .lg-chip-float-1 { left: 24px; top: 24px; }
    .lg-chip-float-2 { right: 24px; bottom: 24px; }
  }
  @media (max-width: 640px) {
    .lg-services { flex-direction: column; }
    .lg-brand-sub { display: none; }
    .lg-intro { grid-template-columns: minmax(0, 1fr); }
      .lg-cantine-choice { grid-template-columns: 72px minmax(0, 1fr); }
      .lg-cantine-choice-image { width: 72px; height: 100px; }
      .lg-cantine-choice-cta { grid-column: 1 / -1; width: 100%; padding-inline: 8px; }
    .lg-guide { grid-template-columns: auto minmax(0, 1fr); gap: 10px 12px; }
    .lg-guide-actions { grid-column: 1 / -1; }
    .lg-chip { flex: 1; }
    .lg-lead { font-size: 16px; }
    .lg-modal-top { padding: 18px 18px 16px; }
    .lg-tabs { margin: 14px 18px 0; }
    .lg-modal-body { padding: 16px 18px 20px; }
    .lg-card { padding: 22px 18px; border-radius: 20px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .lg-root *, .lg-root *::before, .lg-root *::after, .lg-modal-backdrop, .lg-modal { animation: none !important; transition: none !important; }
    .lg-spinner { animation: lg-spin 1.6s linear infinite !important; }
  }
`;

/* ---------- Page de connexion ---------- */
const TOOL_SECTIONS = Object.values(SERVICES).flatMap((s) => s.guides)
  .filter((g) => g.rules.length > 0 || g.faqs?.length > 0);
const MemoCurtainFaq = memo(CurtainFaq);
const LoginCursor = memo(function LoginCursor({ christmas }) {
  return christmas ? <SnowmanCursor /> : <SpiderCursor />;
});
const LoginWelcome = memo(function LoginWelcome({ christmas, service, setService, rhInformation, rhInformationError, cantineChoiceLink, cantineLinkError }) {
  return (
    
      <aside className="lg-left">
        <div className="lg-brand-row">
          <img className="lg-brand-logo" src={CONSULTEO_LOGO_BASE64} alt="Consulteo" />
          {/* <span className="lg-brand-sub">Services RH aux collaborateurs</span> */}
        </div>

        <div className="lg-intro">
          <div className="lg-intro-copy">
            <h2 className="lg-headline">
              Votre quotidien simplifié,<br />
              <span className="lg-mark">en quelques clics!</span>
            </h2>
            {/* <p className="lg-lead">
              Consultation, Cantine et Transport : retrouvez les services et les informations utiles à votre quotidien.
            </p> */}
          </div>
        </div>

        <div className="lg-announcements">
          <RhInformation
            text={rhInformation.text}
            link={rhInformation.link}
            urgent={rhInformation.urgent}
            error={rhInformationError}
          />
          <CantineBanner link={cantineChoiceLink} error={cantineLinkError} />
        </div>

        {/* Choix du service */}
        <div className="lg-services" role="tablist" aria-label="Choix du service">
          {[SERVICES.sante, SERVICES.cantine, SERVICES.transport].map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              className="lg-service"
              data-service={s.id}
              aria-selected={service === s.id}
              onClick={() => setService(s.id)}
            >
              <span className="lg-service-icon">{s.icon}</span>
              <span>
                <span className="lg-service-name">{s.name}</span>
                <span className="lg-service-desc">{s.description}</span>
              </span>
            </button>
          ))}
        </div>

        <ServiceSlogans service={service} />
        {christmas && <div className="lg-festive-area"><ChristmasLandscape/><div className="lg-xmas-globe"><div className="lg-xmas-glass"><ChristmasScene/></div><div className="lg-xmas-base" aria-hidden="true"/></div></div>}
        

        
      </aside>
  );
});
const LoginDecor = memo(function LoginDecor({ christmas }) {
  return (
    <>
        {christmas && <div className="lg-xmas-decor" aria-hidden="true">
          <div className="lg-xmas-garland">{Array.from({length:12},(_,i)=><i key={i} style={{"--i":i}} />)}</div>
          {Array.from({length:6},(_,i)=><span className="lg-xmas-flake" key={i} style={{left:((i*37)%100)+"%",animationDelay:-(i%13)+"s",animationDuration:(8+i%9)+"s",fontSize:(9+i%13)+"px"}}>{i%3===0?<ChristmasFlake/>:<svg viewBox="0 0 12 12" width="100%" height="100%"><circle cx="6" cy="6" r="2.4" fill="currentColor"/></svg>}</span>)}
          
        </div>}
        <div className="lg-blob lg-blob-1" aria-hidden="true" />
        <div className="lg-blob lg-blob-2" aria-hidden="true" />
        <div className="lg-blob lg-blob-3" aria-hidden="true" />

    </>
  );
});
const LoginSnow = memo(function LoginSnow({ christmas }) {
  return christmas ? (
    <><style>{CHRISTMAS_CSS}</style><div className="lg-xmas-global-snow" aria-hidden="true">{Array.from({length:10},(_,i)=><span className="lg-xmas-flake" key={i} style={{left:(i*47%100)+"%",animationDelay:-(i%19)+"s",animationDuration:(12+i%11)+"s",fontSize:(10+i%14)+"px"}}><ChristmasFlake/></span>)}</div></>
  ) : null;
});

export default function LoginPage({ onLogin, error }) {
  const [christmas] = useState(() => new Intl.DateTimeFormat("en-US", {month:"numeric", timeZone:"Indian/Antananarivo"}).format(new Date()) === "12");
  const [registerOpen, setRegisterOpen] = useState(false);
  const [registration, setRegistration] = useState({username:"",employee_number:"",first_name:"",last_name:"",password:"",confirm:""});
  const [registrationMessage,setRegistrationMessage] = useState("");
  const [registerBusy,setRegisterBusy] = useState(false);
  const register = async e => {
    e.preventDefault();
    if(registration.password!==registration.confirm){setRegistrationMessage("Les mots de passe ne correspondent pas.");return;}
    setRegisterBusy(true);
    try {
      const { username, employee_number, first_name, last_name, password } = registration;
      const payload = { username, employee_number, first_name, last_name, password };
      const response=await fetch("/auth/register",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
      const data=await response.json();
      if(!response.ok)throw new Error(typeof data.detail==="string"?data.detail:"Vérifiez les champs saisis.");
      setRegistrationMessage(data.message);
      setRegistration({username:"",employee_number:"",first_name:"",last_name:"",password:"",confirm:""});
      setRegisterOpen(false);
    }catch(error){setRegistrationMessage(error.message)}finally{setRegisterBusy(false)}
  };
  const [credentials, setCredentials] = useState({ username: "", password: "", fonction:"" });
  const [individual,setIndividual]=useState(true);
  const [functions,setFunctions]=useState([]);
  const [functionsError,setFunctionsError]=useState("");
  useEffect(()=>{const c=new AbortController();fetch("/auth/functions",{signal:c.signal}).then(r=>{if(!r.ok)throw Error("Liste des fonctions indisponible.");return r.json()}).then(data=>{if(Array.isArray(data))setFunctions(data)}).catch(e=>{if(e.name!=="AbortError")setFunctionsError(e.message)});return()=>c.abort();},[]);
  const [showPassword, setShowPassword] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [service, setService] = useState("sante");
  const [cantineChoiceLink, setCantineChoiceLink] = useState("");
  const [cantineLinkError, setCantineLinkError] = useState("");
  const [rhInformation, setRhInformation] = useState({ text: "", link: "", urgent: false });
  const [rhInformationError, setRhInformationError] = useState("");

  const submitting = useRef(false);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const loadCantineChoiceLink = async () => {
      try {
        const response = await fetch(`${window.location.origin}/cantine/lien-choix`, {signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])});
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(data?.detail || `Impossible de charger le lien Cantine (HTTP ${response.status}).`);
        }
        if (!data || !(data.link === null || typeof data.link === "string")) {
          throw new Error("Réponse inattendue pour le lien de choix de la cantine.");
        }
        if (active) {
          setCantineChoiceLink(data.link || "");
          setCantineLinkError("");
        }
      } catch (loadError) {
        if (active) setCantineLinkError(loadError.message || "Impossible de charger le lien de choix de la cantine.");
      }
    };
    void loadCantineChoiceLink();
    return () => { active = false; controller.abort(); };
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const loadRhInformation = async () => {
      try {
        const response = await fetch(`${window.location.origin}/information-rh`, {signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])});
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(data?.detail || `Impossible de charger l’information RH (HTTP ${response.status}).`);
        }
        if (!data || !(data.text === null || typeof data.text === "string")
          || !(data.link === null || typeof data.link === "string")
          || typeof data.urgent !== "boolean") {
          throw new Error("Réponse inattendue pour l’information RH.");
        }
        if (active) {
          setRhInformation({
            text: data.text || "",
            link: data.link || "",
            urgent: data.urgent,
          });
          setRhInformationError("");
        }
      } catch (loadError) {
        if (active) setRhInformationError(loadError.message || "Impossible de charger l’information RH.");
      }
    };
    void loadRhInformation();
    return () => { active = false; controller.abort(); };
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setMessage("");
    setBusy(true);
    try {
      await onLogin({username:individual?credentials.username.trim().toUpperCase():credentials.username,password:credentials.password,...(individual?{fonction:credentials.fonction}:{})});
    } catch (e) {
      setMessage(e.message || "Connexion impossible.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };
  const checkCaps = (e) => setCapsOn(!!e.getModifierState?.("CapsLock"));

  return (
    <main className={`lg-root${christmas ? " lg-christmas" : ""}${registerOpen ? " lg-register-open" : ""}`}>
      <LoginSnow christmas={christmas} />
      <style>{CSS}{SHINE_CSS}{christmas ? CHRISTMAS_FIT_CSS : ""}{LOGIN_LAYOUT_CSS}</style>

      {!busy && !registerBusy && <LoginCursor christmas={christmas} />}
      

      <LoginWelcome christmas={christmas} service={service} setService={setService} rhInformation={rhInformation} rhInformationError={rhInformationError} cantineChoiceLink={cantineChoiceLink} cantineLinkError={cantineLinkError} />

      {/* Côté droit : connexion */}
      <section className="lg-right">
        <LoginDecor christmas={christmas} />
        {/* Cordons rouges : informations des services ou règlement intérieur */}
        <MemoCurtainFaq
          sections={TOOL_SECTIONS}
          selectedService={service}
        />

        <div className="lg-chip-float lg-chip-float-1" aria-hidden="true"><CrossIcon /></div>
        <div className="lg-chip-float lg-chip-float-2" aria-hidden="true"><ForkIcon /></div>

        <div className="lg-card">

          {!registerOpen && <form className="lg-form" onSubmit={submit} aria-busy={busy}>
            <div>
              <h1 className="lg-title">Connexion</h1>
              {/* <p className="lg-sub">Après connexion, vous choisissez votre service : Consulteo ou cantine.</p> */}
            </div>

            <div className="lg-group">
              <div style={{display:"flex",gap:8,marginBottom:8}}>{[[true,"Compte individuel"],[false,"Compte existant / RH"]].map(([mode,label])=><button type="button" key={label} onClick={()=>{setIndividual(mode);setCredentials({username:"",password:"",fonction:""});setMessage("");}} aria-pressed={individual===mode} style={{flex:1,padding:"7px 5px",fontSize:11,borderRadius:8,border:"1px solid #b6ceca",background:individual===mode?"#08766f":"#f3f7f6",color:individual===mode?"white":"#173b46"}}>{label}</button>)}</div><label className="lg-label" htmlFor="lg-username">{individual?"Matricule":"Utilisateur"}</label>
              <div className="lg-field">
                <UserIcon />
                <input
                  id="lg-username"
                  autoFocus
                  required
                  autoComplete="username"
                  placeholder={individual?"Votre matricule":"Votre identifiant"}
                  value={credentials.username}
                  onChange={(e) => setCredentials({ ...credentials, username: e.target.value })}
                />
              </div>
            </div>

            {individual&&<div className="lg-group"><label className="lg-label" htmlFor="lg-fonction">Fonction</label><select id="lg-fonction" required value={credentials.fonction} onChange={e=>setCredentials({...credentials,fonction:e.target.value})} style={{width:"100%",padding:11,borderRadius:10,border:"1px solid #bed4cf",background:"#f7fbfa",color:"#173b46"}}><option value="">Sélectionner votre fonction</option>{functions.map(x=><option key={x}>{x}</option>)}</select>{functionsError&&<small style={{color:"#a52d39"}}>{functionsError}</small>}</div>}
            <div className="lg-group">
              <label className="lg-label" htmlFor="lg-password">Mot de passe</label>
              <div className="lg-field">
                <LockIcon />
                <input
                  id="lg-password"
                  required
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Votre mot de passe"
                  value={credentials.password}
                  onChange={(e) => setCredentials({ ...credentials, password: e.target.value })}
                  onKeyDown={checkCaps}
                  onKeyUp={checkCaps}
                  onBlur={() => setCapsOn(false)}
                />
                <button
                  type="button"
                  className="lg-eye"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                  aria-pressed={showPassword}
                  title={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                >
                  {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              </div>
              {capsOn && <div className="lg-caps"><AlertIcon /> Verrouillage majuscules activé</div>}
            </div>

            {(message || error) && (
              <div className="lg-error" role="alert"><AlertIcon /><span>{message || error}</span></div>
            )}

            <button className="lg-btn" type="submit" disabled={busy}>
              {busy ? <><span className="lg-spinner" /> Connexion…</> : <>Se connecter <ArrowIcon /></>}
            </button>

            <hr className="lg-divider" />

            <p className="lg-foot">
              {/* Accès réservé au personnel autorisé.<br /> */}
              Un souci de connexion ? <strong>Contactez le RH.</strong>
            </p>
          </form>}
          {registerOpen && <form className="lg-form" onSubmit={register} style={{display:"grid",gap:8}}>{[["employee_number","Matricule"],["first_name","Prénom"],["last_name","Nom"],["username","Identifiant"],["password","Mot de passe"],["confirm","Confirmer le mot de passe"]].map(([key,label])=><label key={key}>{label}<input style={{width:"100%",boxSizing:"border-box",padding:8,borderRadius:8,border:"1px solid #b5ceca"}} required minLength={["password","confirm"].includes(key)?12:key==="username"?2:1} maxLength={["password","confirm"].includes(key)?256:key==="employee_number"?50:key==="username"?80:100} type={["password","confirm"].includes(key)?"password":"text"} value={registration[key]} onChange={e=>setRegistration({...registration,[key]:e.target.value})}/></label>)}<button type="submit" disabled={registerBusy}>Envoyer la demande</button></form>}
          <button type="button" style={{background:"transparent",border:0,color:"#08766f",fontWeight:700,cursor:"pointer",padding:8}} disabled={busy || registerBusy} onClick={()=>{setRegisterOpen(!registerOpen);setRegistrationMessage("");setRegistration({...registration,password:"",confirm:""})}}>{registerOpen?"Retour à la connexion":"Créer un compte"}</button>{registrationMessage && <p role="status" style={{color:"#164e48",fontSize:12}}>{registrationMessage}</p>}
        </div>
      </section>
    </main>
  );
}
const CHRISTMAS_CSS = `
.lg-snowman-cursor{position:fixed;top:0;left:0;z-index:60;pointer-events:none;opacity:0;filter:drop-shadow(0 3px 5px #142d4633)}
.lg-snowman-cursor svg{display:block;transform:translateY(var(--bob,0px));transition:scale .2s}
.lg-snowman-message{position:absolute;bottom:100%;left:50%;transform:translateX(-50%);white-space:nowrap;background:white;color:#14532d;border:1px solid #b91c1c;border-radius:10px;padding:8px;font-size:12px;font-weight:700;display:none}
.lg-snowman-cursor[data-happy="true"] .lg-snowman-message{display:block}.lg-snowman-cursor[data-happy="true"] svg{scale:1.15}

.lg-xmas-ornament{position:fixed;top:0;left:0;width:clamp(42px,5vw,76px);z-index:6;transform-origin:50% 0;animation:lg-ornament-sway 4s ease-in-out infinite;filter:drop-shadow(0 5px 7px #64112630);pointer-events:none}
.lg-xmas-ornament svg{width:100%;height:auto;display:block;pointer-events:auto}
@keyframes lg-ornament-sway{0%,100%{transform:rotate(calc(-5deg + var(--swing,0deg)))}50%{transform:rotate(calc(5deg + var(--swing,0deg)))}}
.lg-xmas-sparkles{animation:lg-ornament-glow 2.5s ease-in-out infinite alternate}
@keyframes lg-ornament-glow{from{opacity:.35}to{opacity:1}}
@media(prefers-reduced-motion:reduce){.lg-xmas-ornament,.lg-xmas-sparkles{animation:none!important}}

#root .lg-christmas{position:relative;isolation:isolate}
.lg-xmas-global-snow{position:absolute;inset:0;z-index:5;pointer-events:none;overflow:hidden}
.lg-xmas-global-snow .lg-xmas-flake{color:#fff;opacity:.65;filter:drop-shadow(0 0 1px #427c8b)}
.lg-xmas-landscape{position:relative;flex:1 0 180px;min-height:180px;max-height:360px;margin-top:auto;display:flex;align-items:flex-end;justify-content:center;overflow:hidden;border-radius:18px;background:linear-gradient(180deg,#e8f5ef00,#d9ebe9)}
.lg-xmas-landscape svg{display:block;width:100%;height:100%;max-height:360px}
.lg-xmas-landscape-message{position:absolute;top:12%;left:0;right:0;text-align:center;color:#14532d;font-size:clamp(16px,2vw,30px);font-weight:800;letter-spacing:-.03em}
.lg-xmas-landscape-message small{display:block;font-size:12px;font-weight:500;letter-spacing:0;color:#47665a;margin-top:5px}
@media(max-width:600px){.lg-xmas-landscape{flex-basis:180px;max-height:220px}.lg-xmas-landscape-message{font-size:18px}}
@media(prefers-reduced-motion:reduce){.lg-xmas-global-snow{display:none}}

.lg-xmas-flake svg{display:block;width:1em;height:1em}
.lg-xmas-greeting span{display:inline-flex;width:13px;height:13px;vertical-align:middle;margin:0 4px;color:#b91c1c}
.lg-xmas-glass>svg{display:block;width:100%;height:100%}
.lg-xmas-garland i:nth-child(2n){margin-top:15px}

#root .lg-christmas .lg-left{background:radial-gradient(circle at 0 0,#e1f3e8,transparent 42%),#fffafa}
#root .lg-christmas .lg-headline{color:#14532d}
#root .lg-christmas .lg-mark{background:linear-gradient(transparent 65%,#fecaca 65%)}
#root .lg-christmas .lg-right{isolation:isolate;background:radial-gradient(ellipse at 80% 0,#276b49,transparent 65%),linear-gradient(150deg,#103e2d,#09271e)}
#root .lg-christmas .lg-card{z-index:2;background:linear-gradient(145deg,#fff,#fff8f8);border:1px solid #f3d3d3;box-shadow:0 20px 60px #071c1870}
#root .lg-christmas .lg-btn{background:linear-gradient(145deg,#b91c1c,#991b1b);border-color:#991b1b;box-shadow:0 8px 20px #991b1b30}
.lg-xmas-greeting{color:#991b1b;background:#fff0f0;border:1px solid #fecaca;border-radius:10px;padding:9px 6px;text-align:center;font-size:12px;font-weight:700;margin-bottom:16px}
.lg-xmas-decor{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0}
.lg-xmas-flake{position:absolute;top:-25px;color:#fff;opacity:.8;animation:lg-xmas-fall 12s linear infinite}
@keyframes lg-xmas-fall{0%{transform:translate(0,-30px) rotate(0deg)}100%{transform:translate(45px,110vh) rotate(180deg)}}
.lg-xmas-garland{position:absolute;top:0;left:0;right:0;height:35px;display:flex;justify-content:space-around;border-top:3px solid #8ca98a}
.lg-xmas-garland i{width:12px;height:19px;border-radius:50%;background:#f8e6a4;box-shadow:0 0 14px #f8e6a4;margin-top:8px}
.lg-xmas-garland i:nth-child(3n){background:#ef4444;box-shadow:0 0 14px #ef4444}.lg-xmas-garland i:nth-child(3n + 1){background:#86efac;box-shadow:0 0 14px #86efac}
.lg-xmas-globe{position:absolute;right:16px;bottom:14px;width:118px;filter:drop-shadow(0 6px 12px #0005)}
.lg-xmas-glass{position:relative;height:112px;border-radius:50%;overflow:hidden;border:2px solid #ffffffaa;background:radial-gradient(circle at 25% 18%,#ffffff88,transparent 25%),radial-gradient(circle at 50% 90%,#d9f3ff,#77b6c655 70%);box-shadow:inset 0 0 16px #ffffff55}
.lg-xmas-glass::after{content:"";position:absolute;inset:0;background-image:radial-gradient(circle,#fff 1px,transparent 2px);background-size:17px 23px;animation:lg-xmas-globe-snow 5s linear infinite}
@keyframes lg-xmas-globe-snow{to{background-position:15px 46px}}
.lg-xmas-tree,.lg-xmas-snowman{position:absolute;bottom:13px;z-index:1;font-size:45px;left:10px}.lg-xmas-snowman{font-size:32px;left:59px;bottom:11px}
.lg-xmas-ground{position:absolute;bottom:-8px;left:-10%;width:120%;height:29px;background:white;border-radius:50%}
.lg-xmas-base{background:linear-gradient(#b91c1c,#7f1d1d);color:#fff;border-radius:8px;text-align:center;font-size:8px;letter-spacing:.08em;font-weight:800;padding:9px 2px;margin-top:-6px;position:relative}
@media(max-width:1100px){.lg-xmas-globe{width:88px;right:8px;bottom:8px}.lg-xmas-glass{height:84px}.lg-xmas-tree{font-size:32px;left:5px}.lg-xmas-snowman{font-size:24px;left:44px}}
@media(max-width:600px){#root .lg-christmas .lg-right{padding-bottom:115px}.lg-xmas-globe{right:calc(50% - 44px)}}
@media(prefers-reduced-motion:reduce){.lg-xmas-flake,.lg-xmas-glass::after{animation:none!important}.lg-xmas-flake{top:12%}}
`;

function ChristmasFlake(){
  return <svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
    {[0,60,120].map(a=><g key={a} transform={`rotate(${a} 12 12)`}><path d="M12 2v20M8.5 5.5 12 9l3.5-3.5M8.5 18.5 12 15l3.5 3.5"/></g>)}
  </svg>;
}
function ChristmasScene(){
  return <svg viewBox="0 0 120 120" aria-hidden="true">
    <path d="M0 98Q28 85 60 98T120 94V120H0Z" fill="#f8fafc"/>
    <path d="M38 78h8v24h-8z" fill="#80513a"/>
    <path d="M42 18 18 55h12L12 77h15L8 96h68L57 77h15L54 55h12Z" fill="#14532d"/>
    <path d="m42 18-24 37 24-8 24 8Zm-12 42L12 77l30-7 30 7ZM27 81 8 96l34-8 34 8Z" fill="#d9f2e4"/>
    <path d="m42 9 2.4 5.5 6 .5-4.6 4 1.4 5.8-5.2-3-5.2 3 1.4-5.8-4.6-4 6-.5Z" fill="#f5d078"/>
    <g fill="#c52b39"><circle cx="29" cy="62" r="3"/><circle cx="55" cy="80" r="3"/><circle cx="43" cy="53" r="2.5"/></g>
    <g fill="#f5d078"><circle cx="48" cy="65" r="2.5"/><circle cx="24" cy="84" r="2.5"/></g>
    <path d="m76 80-11-8m31 8 11-10" stroke="#80513a" strokeWidth="2.5" strokeLinecap="round"/>
    <circle cx="86" cy="90" r="15" fill="#f8fafc" stroke="#c8dce5"/>
    <circle cx="86" cy="69" r="11" fill="#fff" stroke="#c8dce5"/>
    <path d="M73 61h26v4H73zM78 48h16v13H78z" fill="#19374a"/>
    <path d="M78 57h16v4H78zM75 77q11 5 22 0v5q-11 5-22 0zM91 81h5v14h-5z" fill="#b91c1c"/>
    <g fill="#19374a"><circle cx="82" cy="68" r="1.4"/><circle cx="90" cy="68" r="1.4"/><circle cx="86" cy="87" r="1.6"/><circle cx="86" cy="94" r="1.6"/></g>
    <path d="m86 71 9 2-9 2z" fill="#ea8b37"/>
    <path d="M15 35Q20 15 42 9" stroke="#fff" strokeOpacity=".6" strokeWidth="3" strokeLinecap="round" fill="none"/>
  </svg>;
}

function ChristmasLandscape(){
  return <div className="lg-xmas-landscape" aria-hidden="true">
    <svg viewBox="0 0 1000 300" preserveAspectRatio="xMidYMax meet">
      <defs><linearGradient id="winterHill" x2="0" y2="1"><stop stopColor="#fff"/><stop offset="1" stopColor="#dcebed"/></linearGradient></defs>
      <path d="M0 210Q140 150 300 220T620 205T1000 190V300H0Z" fill="#c6dfdf"/>
      <path d="M0 250Q180 195 350 255T690 235T1000 230V300H0Z" fill="url(#winterHill)"/>
      {[{x:55,y:82,s:1.3},{x:180,y:145,s:.85},{x:820,y:105,s:1.15},{x:920,y:65,s:1.5}].map(({x,y,s},i)=><g key={i} transform={`translate(${x} ${y}) scale(${s})`}>
        <rect x="38" y="100" width="12" height="25" fill="#80513a"/>
        <path d="M44 0 12 48h15L2 80h18L-8 112H96L68 80h18L61 48h15Z" fill={i%2?"#276b49":"#14532d"}/>
        <path d="M44 0 12 48 44 38 76 48ZM27 55 2 80 44 69 86 80ZM20 88-8 112 44 100 96 112Z" fill="#f8fafc"/>
        {[ [30,60],[58,86],[18,96],[50,44] ].map(([cx,cy],j)=><circle key={j} cx={cx} cy={cy} r="3.5" fill={j%2?"#d9aa4e":"#b91c1c"}/>)}
      </g>)}
      {[{x:270,y:242,c:"#b91c1c"},{x:315,y:254,c:"#0f766e"},{x:730,y:242,c:"#b91c1c"}].map(({x,y,c},i)=><g key={i} transform={`translate(${x} ${y})`}><rect width="42" height="32" rx="3" fill={c}/><rect x="18" width="6" height="32" fill="#f5d078"/><rect y="9" width="42" height="5" fill="#f5d078"/><path d="M21 0C0-20 0 2 21 0C42-20 42 2 21 0" fill="none" stroke="#d9aa4e" strokeWidth="3"/></g>)}
      <svg x="435" y="150" width="130" height="130" viewBox="0 0 120 120"><ChristmasScene/></svg>
      {Array.from({length:28},(_,i)=><circle key={i} cx={i*97%1000} cy={i*53%270} r={1+i%3} fill="#fff" opacity=".8"/>)}
    </svg>
    <div className="lg-xmas-landscape-message">Joyeuses fêtes de fin d’année</div>
  </div>;
}


function SnowmanCursor(){
  const ref=useRef(null);
  useEffect(()=>{
    if(window.matchMedia("(prefers-reduced-motion: reduce), (pointer: coarse)").matches)return;
    const root=ref.current, el=root.querySelector(".lg-snowman-cursor"), rig=el.querySelector(".sm-rig");
    const legs=[el.querySelector(".sm-leg-l"),el.querySelector(".sm-leg-r")], arms=[el.querySelector(".sm-arm-l"),el.querySelector(".sm-arm-r")];
    const marks=[...root.querySelectorAll(".sm-print")];
    const face=el.querySelector(".sm-face"), eyes=el.querySelector(".sm-eyes"), nose=el.querySelector(".sm-nose"), head=el.querySelector(".sm-head");
    let lookX=0,lookY=0;
    const armPose=[{reach:0},{reach:0}];
    let x=50,y=70,tx=x,ty=y,raf=0,last=0,until=0,seen=false,over=false,phase=0,travel=0,slot=0,side=1,heading=0,blend=0;
    const footprints=Array(4).fill(null);
    const armPaths=arms.map(arm=>arm.querySelectorAll("path"));
    let lastActivity=0;
    const blocked=()=>over;
    const schedule=()=>{if(!raf&&!document.hidden&&seen&&!blocked()){last=0;raf=requestAnimationFrame(frame);}};
    const stop=()=>{cancelAnimationFrame(raf);raf=0;last=0;root.style.visibility="hidden";};
    const move=e=>{
      seen=true;tx=e.clientX;ty=e.clientY;
      over=e.target instanceof Element && Boolean(e.target.closest(".lg-card, .cf-overlay"));
      lastActivity=performance.now();
      if(blocked())stop();else schedule();
    };
    const click=e=>{if(!blocked()&&Math.hypot(e.clientX-x,e.clientY-y)<45){until=performance.now()+2800;lastActivity=performance.now();schedule();}};
    const frame=t=>{
      raf=0;
      if(document.hidden||blocked()||t-lastActivity>4000){stop();return;}
      const dt=Math.min(40,t-last||16);last=t;
      const dx=tx-x,dy=ty-y,d=Math.hypot(dx,dy),ox=x,oy=y;
      if(d>55){const step=Math.min(d-55,dt*.24);x+=dx/d*step;y+=dy/d*step;}
      x=Math.max(42,Math.min(window.innerWidth-42,x));y=Math.max(65,Math.min(window.innerHeight-65,y));
      const moved=Math.hypot(x-ox,y-oy),visible=seen&&!blocked();
      if(moved>.05)heading=Math.atan2(y-oy,x-ox);
      blend+=(Math.min(1,moved/(dt*.16||1))-blend)*.18;
      phase+=moved*Math.PI/18;
      travel+=moved;
      if(travel>=18){travel%=18;side=-side;if(visible){footprints[slot]={x:x-Math.cos(heading)*14-Math.sin(heading)*side*9,y:y+48-Math.sin(heading)*14+Math.cos(heading)*side*9,a:heading*180/Math.PI+90,born:t};slot=(slot+1)%4;}}
      root.style.visibility=visible?"visible":"hidden";
      el.style.transform="translate("+x+"px,"+y+"px) translate(-50%,-50%)";
      el.style.opacity=visible?"1":"0";
      const swing=Math.sin(phase)*blend, bob=Math.abs(Math.sin(phase))*3*blend;
      rig.setAttribute("transform","translate(0 "+(-bob)+") rotate("+(swing*3)+" 55 78)");
      legs.forEach((leg,i)=>{const q=i? -swing:swing;leg.setAttribute("transform","translate("+(q*3)+" "+(-Math.max(0,q)*7)+") rotate("+(q*23)+" "+(i?65:45)+" 104)");});
      const matrix=rig.getScreenCTM()?.inverse();
      arms.forEach((_,i)=>{
        const sign=i?1:-1, sx=i?79:31, sy=73;
        if(!matrix)return;
        const target=new DOMPoint(tx,ty).matrixTransform(matrix);
        const vx=target.x-sx,vy=target.y-sy,dist=Math.hypot(vx,vy);
        const active=visible&&(Math.abs(dx)<22||Math.sign(dx)===sign);
        const weight=active?Math.max(0,Math.min(1,(155-dist)/65)):0;
        const pose=armPose[i];
        const smooth=1-Math.exp(-dt/110);
        pose.reach+=(weight-pose.reach)*smooth;
        const w=pose.reach;
        const ux=vx/Math.max(1,dist),uy=vy/Math.max(1,dist);
        const stretch=Math.min(49,Math.max(26,dist-3));
        const hx=sx+sign*22*(1-w)+ux*stretch*w;
        const hy=sy+(swing*sign*8+4)*(1-w)+uy*stretch*w;
        const ex=(sx+hx)/2-sign*uy*7*w+sign*4*(1-w);
        const ey=(sy+hy)/2+sign*ux*7*w+8*(1-w);
        const angle=Math.atan2(hy-ey,hx-ex);
        const grip=w*Math.max(0,Math.min(1,(75-dist)/30))*(.65+.35*Math.sin(t/180));
        const paths=armPaths[i];
        const limb="M"+sx+" "+sy+" Q"+ex+" "+ey+" "+hx+" "+hy;
        paths[0].setAttribute("d",limb);
        paths[2].setAttribute("d",limb);
        paths[2].setAttribute("stroke-width","1.2");
        const finger=(offset,len)=>{const a=angle+offset*(1-grip*.45);return "M"+hx+" "+hy+" q"+(Math.cos(a)*len*.65)+" "+(Math.sin(a)*len*.65)+" "+(Math.cos(a+offset*grip)*len)+" "+(Math.sin(a+offset*grip)*len);};
        paths[1].setAttribute("d",finger(-.85,12)+finger(.1,14)+finger(.95,11));
      });
      const gazeX=tx-x,gazeY=ty-(y-18),gazeLength=Math.max(35,Math.hypot(gazeX,gazeY));
      const easing=1-Math.exp(-dt/95);
      lookX+=(gazeX/gazeLength-lookX)*easing;
      lookY+=(gazeY/gazeLength-lookY)*easing;
      head.setAttribute("transform","rotate("+(lookX*7)+" 55 70)");
      face.setAttribute("transform","translate("+(lookX*8)+" "+(lookY*5)+")");
      eyes.setAttribute("transform","translate("+(lookX*2)+" "+(lookY*2)+")");
      nose.setAttribute("d","M54 53 Q"+(54+lookX*7)+" "+(53+lookY*7)+" "+(54+lookX*19)+" "+(57+lookY*15)+" L54 61Z");
      el.dataset.happy=String(t<until);
      marks.forEach((mark,i)=>{const p=footprints[i];mark.style.opacity=p?String(Math.max(0,1-(t-p.born)/3200)*.65):"0";if(p)mark.style.transform="translate("+p.x+"px,"+p.y+"px) translate(-50%,-50%) rotate("+p.a+"deg)";});
      raf=requestAnimationFrame(frame);
    };
    const visibility=()=>{if(document.hidden)stop();else if(performance.now()-lastActivity<4000)schedule();};
    document.addEventListener("visibilitychange",visibility);
    window.addEventListener("pointermove",move,{passive:true});window.addEventListener("click",click);
    return()=>{cancelAnimationFrame(raf);document.removeEventListener("visibilitychange",visibility);window.removeEventListener("pointermove",move);window.removeEventListener("click",click);};
  },[]);
  return createPortal(<div ref={ref} aria-hidden="true" style={{position:"fixed",inset:0,zIndex:9999,pointerEvents:"none",visibility:"hidden"}}>
    {Array.from({length:4},(_,i)=><svg key={i} className="sm-print" viewBox="0 0 18 26" width="12" height="18" style={{position:"absolute",top:0,left:0,opacity:0}}><path d="M5 2Q9-1 13 3L16 11Q16 16 11 17L6 17Q2 16 2 11Z M5 20Q9 18 13 20L12 25H6Z" fill="#8caeb7" stroke="#f8fafc" strokeWidth=".8"/><path d="M4 7h10M4 11h10" stroke="#d9e9ed" strokeWidth="1"/></svg>)}
    <div className="lg-snowman-cursor">
    <svg viewBox="0 0 110 150" width="90" height="123" style={{overflow:"visible"}}>
      <defs>
        <radialGradient id="smSnow" cx=".28" cy=".22" r=".8"><stop stopColor="#fff"/><stop offset=".55" stopColor="#f3f8fa"/><stop offset="1" stopColor="#a7c6d3"/></radialGradient>
        <linearGradient id="smHat"><stop stopColor="#101c29"/><stop offset=".45" stopColor="#455766"/><stop offset="1" stopColor="#101c29"/></linearGradient>
        <linearGradient id="smRed" x2="1" y2="1"><stop stopColor="#f05252"/><stop offset=".5" stopColor="#b91c1c"/><stop offset="1" stopColor="#70182a"/></linearGradient>
        <linearGradient id="smBoot" x2="0" y2="1"><stop stopColor="#5b4034"/><stop offset="1" stopColor="#201b1a"/></linearGradient>
      </defs>
      <ellipse cx="55" cy="139" rx="33" ry="6" fill="#233f4b" opacity=".16"/>
      <g className="sm-leg-l"><path d="M45 103 42 121 39 132" fill="none" stroke="#c2d7e0" strokeWidth="11" strokeLinecap="round"/><path d="M36 124q7-3 13 2l1 10H28q-4-8 8-12" fill="url(#smBoot)" stroke="#32251f"/><path d="M29 136h21" stroke="#101820" strokeWidth="3" strokeLinecap="round"/></g>
      <g className="sm-leg-r"><path d="M65 103 68 121 71 132" fill="none" stroke="#c2d7e0" strokeWidth="11" strokeLinecap="round"/><path d="M74 124q-7-3-13 2l-1 10h22q4-8-8-12" fill="url(#smBoot)" stroke="#32251f"/><path d="M60 136h21" stroke="#101820" strokeWidth="3" strokeLinecap="round"/></g>
      <g className="sm-rig">
        <ellipse cx="55" cy="96" rx="29" ry="29" fill="url(#smSnow)" stroke="#a9c6d1"/>
        <g className="sm-head"><ellipse cx="55" cy="53" rx="23" ry="24" fill="url(#smSnow)" stroke="#a9c6d1"/>
        <ellipse cx="55" cy="32" rx="33" ry="6" fill="#14232e"/><path d="M35 31 37 9Q55 4 73 9L75 31Z" fill="url(#smHat)"/><ellipse cx="55" cy="9" rx="18" ry="4" fill="#394957"/><path d="M36 23Q55 28 74 23L75 31Q55 35 35 31Z" fill="url(#smRed)"/>
        </g><path d="M33 69Q55 80 77 69L75 80Q55 90 35 80Z" fill="url(#smRed)"/><path d="M62 80Q69 94 65 109L77 111Q81 92 72 78Z" fill="url(#smRed)"/><path d="M66 108l-1 5m5-4v5m5-4v5" stroke="#8b1726" strokeWidth="2"/>
        <g fill="#25313b"><circle cx="55" cy="94" r="3"/><circle cx="55" cy="108" r="3"/></g><g className="sm-face"><g className="sm-eyes"><g fill="#25313b"><circle cx="47" cy="49" r="3"/><circle cx="63" cy="49" r="3"/></g><g fill="#fff"><circle cx="46" cy="48" r=".9"/><circle cx="62" cy="48" r=".9"/></g></g>
        <path className="sm-nose" d="M54 53Q61 52 72 57L54 61Z" fill="#e88b37" stroke="#bd6427" strokeWidth=".7"/><path d="M45 63Q55 71 65 63" fill="none" stroke="#34434d" strokeWidth="1.8" strokeLinecap="round"/>
        <ellipse cx="39" cy="58" rx="4" ry="2" fill="#e9a6a6" opacity=".45"/><ellipse cx="70" cy="58" rx="4" ry="2" fill="#e9a6a6" opacity=".45"/></g>
        <g className="sm-arm-l" fill="none" strokeLinecap="round" strokeLinejoin="round"><path d="M31 73 16 84 9 73" stroke="#644536" strokeWidth="6"/><path d="M9 73 5 65M9 73 15 66" stroke="#644536" strokeWidth="3"/><path d="M30 72 16 82" stroke="#ad8260" strokeWidth="1.5"/></g>
        <g className="sm-arm-r" fill="none" strokeLinecap="round" strokeLinejoin="round"><path d="M79 73 94 84 101 73" stroke="#644536" strokeWidth="6"/><path d="M101 73 105 65M101 73 95 66" stroke="#644536" strokeWidth="3"/><path d="M80 72 94 82" stroke="#ad8260" strokeWidth="1.5"/></g>
      </g>
    </svg></div>
  </div>, document.body);
}

const CHRISTMAS_FIT_CSS = `
/* Compact desktop layout: fit the available viewport, not the browser zoom. */
@media (min-width:901px) {
  .lg-root.lg-christmas {height:100dvh;min-height:0;grid-template-columns:minmax(0,1fr) clamp(285px,27vw,440px);}
  .lg-root.lg-christmas .lg-left {padding:clamp(12px,3vh,30px) clamp(16px,3vw,44px);gap:clamp(8px,1.6vh,16px);overflow-y:auto;}
  .lg-christmas .lg-brand-logo {width:clamp(115px,11vw,165px);max-height:clamp(26px,5vh,42px);}
  .lg-christmas .lg-intro-copy {grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);gap:12px;}
  .lg-christmas .lg-headline {font-size:clamp(21px,min(2.5vw,4.2vh),36px);letter-spacing:-.6px;}
  .lg-christmas .lg-lead {display:block;font-size:clamp(11px,1vw,14px);line-height:1.4;}
  .lg-christmas .lg-announcements {grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;}
  .lg-christmas .rh-card {min-height:0;padding:12px;gap:7px;border-radius:14px;grid-template-rows:auto auto auto auto;}
  .lg-christmas .rh-head {gap:6px;}
  .lg-christmas .rh-icon {width:26px;height:26px;flex-basis:26px;}
  .lg-christmas .rh-label {font-size:9px;}
  .lg-christmas .rh-live {padding:3px 7px;font-size:10px;gap:4px;}
  .lg-christmas .rh-live>svg:first-child {width:18px;height:18px;flex-basis:18px;}
  .lg-christmas .rh-text {font-size:clamp(12px,1vw,15px);line-height:1.4;max-height:none;overflow:visible;}
  .lg-christmas .cb-card {grid-template-columns:clamp(54px,5.5vw,84px) minmax(0,1fr);gap:8px;padding:10px;border-radius:14px;}
  .lg-christmas .cb-photo {height:clamp(65px,12vh,105px);}
  .lg-christmas .cb-copy .ss-banner-text {font-size:clamp(12px,1.2vw,17px);}
  .lg-christmas .cb-tag {font-size:10px;}
  .lg-christmas .cb-cta,.lg-christmas .rh-cta {min-height:34px;font-size:11px;}
  .lg-christmas .lg-services {gap:10px;}
  .lg-christmas .lg-service {padding:10px;gap:10px;border-radius:12px;}
  .lg-christmas .lg-service-icon {width:34px;height:34px;border-radius:9px;}
  .lg-christmas .lg-service-name {font-size:15px;}
  .lg-christmas .lg-service-desc {font-size:11px;}
  .lg-christmas .lg-left>.lg-xmas-landscape {flex:1 0 105px;min-height:105px;max-height:240px;margin-top:auto;}
  .lg-christmas .lg-xmas-landscape-message {top:5%;font-size:clamp(15px,2vw,24px);}
  .lg-christmas .lg-xmas-landscape-message small {font-size:10px;}
  .lg-christmas .lg-right {padding:48px clamp(14px,2.5vw,32px) 60px;overflow-y:auto;}
  .lg-christmas .lg-card {padding:clamp(16px,3vh,28px);max-width:360px;margin:auto;}
  .lg-christmas .lg-form {gap:clamp(9px,1.7vh,16px);}
  .lg-christmas .lg-title {font-size:25px;margin-top:7px;}
  .lg-christmas .lg-field {height:40px;}
  .lg-christmas .lg-field input {font-size:14px;}
  .lg-christmas .lg-label,.lg-christmas .lg-foot {font-size:12px;}
  .lg-christmas .lg-group {gap:5px;}
  .lg-christmas .lg-btn {height:42px;font-size:14px;}
  .lg-christmas .lg-xmas-greeting {margin-bottom:10px;padding:6px;font-size:11px;}
  .lg-christmas .lg-xmas-globe {width:76px;bottom:6px;right:8px;}
  .lg-christmas .lg-xmas-glass {height:72px;}
}
`;

const LOGIN_LAYOUT_CSS = `
#root .lg-root .lg-right{display:flex;flex-direction:column;justify-content:flex-start;align-items:center;gap:12px;padding:16px clamp(12px,2vw,28px) 24px;overflow-y:auto;min-width:0}
#root .lg-root .lg-card{margin:0 auto;flex:none;max-width:440px;z-index:2}
#root .lg-root .lg-right .lg-chip-float{display:none}
#root .lg-root .lg-right .lg-xmas-globe{display:none}
#root .lg-root .lg-right .lg-xmas-garland{opacity:.55;pointer-events:none}
@media(pointer:coarse){.lg-snowman-cursor,.lg-xmas-global-snow{display:none!important}}
@media(prefers-reduced-motion:reduce){.lg-xmas-global-snow,.lg-snowman-cursor{display:none!important}}

#root .lg-root .lg-right{gap:18px;padding:24px clamp(12px,2vw,28px);justify-content:flex-start}
#root .lg-root .lg-card{width:100%;box-sizing:border-box;margin:0 auto;animation:none}
#root .lg-root .lg-right .lg-xmas-decor{pointer-events:none}
#root .lg-root .lg-right .lg-xmas-greeting{display:block}
#root .lg-root .lg-right .lg-blob{animation:none}
#root .lg-root .lg-announcements{grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
@media(max-width:900px){#root .lg-root{height:auto;min-height:100dvh;overflow:visible;grid-template-columns:minmax(0,1fr)}#root .lg-root .lg-right{order:-1;overflow:visible;padding:20px 16px}#root .lg-root .lg-left{overflow:visible}}
@media(prefers-reduced-motion:reduce){.lg-xmas-decor,.lg-xmas-global-snow{display:none!important}}

.lg-festive-area{position:relative;display:flex;align-items:flex-end;min-height:150px;flex:1 0 150px;margin-top:auto;isolation:isolate}
.lg-festive-area .lg-xmas-landscape{width:100%;height:100%;min-height:150px;max-height:340px;flex:1}
.lg-festive-area .lg-xmas-globe{display:block;position:absolute;bottom:8px;right:12px;width:88px;pointer-events:none}
.lg-festive-area .lg-xmas-landscape-message{font-size:clamp(15px,2vw,25px)}
@media(max-width:900px){.lg-festive-area{min-height:180px;flex:none}.lg-festive-area .lg-xmas-landscape{height:180px}}
@media(prefers-reduced-motion:reduce){.lg-festive-area *,.lg-festive-area *::after{animation:none!important}}

#root .lg-root .lg-right .lg-card{min-width:0;overflow-wrap:anywhere}
#root .lg-root .lg-intro-copy{grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))}
#root .lg-root .lg-left{min-width:0}
#root .lg-root .lg-right .lg-xmas-garland{top:0}
#root .lg-root .lg-right .cf-cord-area{margin-top:12px}
@media(max-width:900px){#root .lg-root .lg-left{height:auto;min-height:0}.lg-festive-area{margin-top:12px}}

#root .lg-root .lg-right .cf-cord-area{margin-top:0;background:transparent;box-shadow:none;border:0}

/* Fit the normal sign-in screen without changing browser zoom. Keep overflow
   accessible for long announcements, registration and small displays. */
@media(min-width:901px){
  #root .lg-root{height:100dvh;min-height:0;box-sizing:border-box;overflow:hidden}
  #root .lg-root .lg-left{box-sizing:border-box;min-height:0;gap:clamp(6px,1.2vh,14px);padding:clamp(10px,2vh,22px) clamp(16px,3vw,40px);scrollbar-width:none}
  #root .lg-root .lg-right{box-sizing:border-box;min-height:0;gap:clamp(5px,1vh,12px);padding:clamp(8px,1.5vh,18px) clamp(12px,2vw,28px);justify-content:center;scrollbar-width:none}
  #root .lg-root .lg-left::-webkit-scrollbar,#root .lg-root .lg-right::-webkit-scrollbar{display:none}
  #root .lg-root .lg-right .lg-card{padding:clamp(12px,2vh,24px);margin:0 auto}
  #root .lg-root .lg-form{gap:clamp(7px,1.3vh,14px)}
  #root .lg-root .lg-field,#root .lg-root .lg-btn{height:clamp(36px,5.6vh,48px)}
  #root .lg-root .lg-intro{gap:12px}
  #root .lg-root .lg-intro-copy{gap:6px}
  #root .lg-root .lg-festive-area{flex:1 1 65px;min-height:0}
  #root .lg-root .lg-festive-area .lg-xmas-landscape{min-height:0;max-height:100%;flex:1 1 auto}
  #root .lg-root .cf-cord-area .cf-cord{min-height:0}
  #root .lg-root .cf-cord-area .cf-tassel{height:clamp(24px,4.5vh,38px)}
  #root .lg-root .cf-cord-area .cf-cord .cf-label{min-height:28px}
  #root .lg-root .lg-right:has(form input[autocomplete="new-password"]){justify-content:flex-start}
  #root .lg-root .lg-right:has(form input[required][minlength="12"]){justify-content:flex-start}
}

@media(min-width:901px){
  html:has(#root .lg-root),body:has(#root .lg-root),#root:has(.lg-root){height:100dvh!important;max-height:100dvh!important;min-height:0!important;overflow:hidden!important;margin:0!important;padding:0!important;box-sizing:border-box!important}
  #root .lg-root{height:100dvh!important;max-height:100dvh!important;grid-template-rows:minmax(0,1fr);overflow:hidden!important}
  #root .lg-root:not(.lg-register-open) .lg-right{overflow:hidden!important;justify-content:flex-start;min-height:0}
  #root .lg-root.lg-register-open .lg-right{overflow-y:auto!important;justify-content:flex-start}
  #root .lg-root .lg-left{overflow-y:auto;scrollbar-width:none}
  #root .lg-root .lg-right .cf-cord-area{flex-shrink:0}
}
@media(min-width:901px) and (max-height:600px){
  #root .lg-root:not(.lg-register-open) .lg-right{overflow-y:auto!important;scrollbar-width:none}
}

/* Keep the form responsive: decorative effects use short, finite animations. */
#root .lg-root .lg-brand-row,#root .lg-root .lg-intro,#root .lg-root .lg-services{animation:lg-rise .24s ease both}
#root .lg-root .lg-card::before{animation:none}
#root .lg-root .rh-card.is-live,#root .lg-root .rh-card.is-urgent.is-live{animation:none;outline-color:#FBC95A}
#root .lg-root .rh-sparkle-field i{animation-iteration-count:2}
#root .lg-root .rh-live>svg:first-child,#root .lg-root .rh-priority>svg:first-child{animation-iteration-count:4}
#root .lg-root .rh-sparkle,#root .lg-root .cb-cta::after{animation-iteration-count:3}
#root .lg-root .lg-xmas-glass::after{animation:none}
#root .lg-root .lg-card .lg-btn:active:not(:disabled){transform:translateY(1px)}
@media(prefers-reduced-motion:reduce){
 #root .lg-root .lg-brand-row,#root .lg-root .lg-intro,#root .lg-root .lg-services{animation:none}
}
`;

