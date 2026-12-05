import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import "../App.css";
import DailyDashboard, { uniquePeople, durationTotal } from "./DailyDashboard.jsx";
const dashboardDate = r => dayKey(effective(r));
import CONSULTATION_STYLES from "./Consultation.css?inline";
import ConfirmDialog from "../shared/ConfirmDialog.jsx";
import Icon from "../shared/Icon.jsx";
import useNotificationSound from "../shared/useNotificationSound.jsx";
import RhInformationAccess from "../RhInformationAccess.jsx";
import usePolling from "../shared/usePolling.js";
import { CLAY_S } from "./clayTheme.js";

const API = window.location.origin;
const JOURS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const MOIS = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];
const CONSULTATION_TYPES = ["Consultation simple", "Accompagnement"];
const RESULT_LABELS = {
  consultation: "Consultation",
  RM: "Repos médical",
  M: "Assistante maternelle/paternelle",
};

/* ---------- Paramètres des créneaux (à ajuster si besoin) ---------- */
const SLOT = 15;                   // durée d'un créneau en minutes
const CAPACITY = 2;                // personnes max par créneau en temps normal
const MAX_URGENT = 3;              // personnes max par créneau en cas d'urgence (exception)
const DASHBOARD_PAGE_SIZE = 10;
const DAY_START = 8 * 60;          // début de journée : 08:00
const DAY_END = 17 * 60;           // fin de journée   : 17:00
const GRID_END = 23 * 60;          // dernière heure affichée : 23:00
const BREAK_START = 11 * 60 + 45;  // début pause médecin : 11:45
const BREAK_END = 13 * 60 + 30;    // fin pause médecin   : 13:30

/* Use Madagascar wall-clock values throughout, independent of the computer timezone. */
const MADAGASCAR_TIME_ZONE = "Indian/Antananarivo";
const madagascarNow = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: MADAGASCAR_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return new Date(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    Number(values.hour),
    Number(values.minute),
    Number(values.second),
  );
};

/* ---------- Utilitaires de dates (heure de Madagascar) ---------- */
const pad = (n) => String(n).padStart(2, "0");
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const isAntennaRdv = (r) => !r.lieu_consultation || String(r.lieu_consultation).toLowerCase() === "antenne";
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayKeyOffset = (key, offset) => {
  const date = new Date(`${key}T00:00`);
  date.setDate(date.getDate() + offset);
  return dayKey(date);
};
const toInput = (d) => `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const toApiDateTime = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  return `${dayKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const resultLabel = (result) => RESULT_LABELS[result] || result;
const isSimpleConsultation = (reason) => (
  String(reason || "").split(" : Planning J :", 1)[0].trim().toLocaleLowerCase() === "consultation simple"
);
const returnedBy = (rdv, cutoff) => rdv.retour && (
  !rdv.date_retour || toDate(rdv.date_retour) <= cutoff
);
const timeValue = (value) => typeof value === "string" ? value.slice(0, 5) : "";
const readApiJson = async (response, endpoint) => {
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error(`Le serveur a renvoyé une page au lieu des données de ${endpoint}. Vérifiez que le proxy et le backend sont à jour.`);
  }
  try {
    return await response.json();
  } catch {
    throw new Error(`La réponse de ${endpoint} est illisible. Réessayez ou contactez l'administrateur.`);
  }
};

/* Parse tolérante : null/undefined → Invalid Date ; "YYYY-MM-DD HH:MM:SS.ffffff" accepté partout */
const toDate = (v) => {
  if (v instanceof Date) return v;
  if (typeof v !== "string") return new Date(NaN);
  return new Date(v.trim().replace(" ", "T").replace(/(\.\d{3})\d+/, "$1"));
};
const fmt = (iso) => toDate(iso).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });

/* Clé d'un créneau de 15 min : "YYYY-MM-DDTHH:MM" */
const slotKey = (d) => `${dayKey(d)}T${pad(d.getHours())}:${pad(Math.floor(d.getMinutes() / SLOT) * SLOT)}`;
/* Un créneau est "passé" une fois terminé (le créneau en cours reste réservable) */
const isPastSlot = (d) => d.getTime() + SLOT * 60_000 <= madagascarNow().getTime();

/* Créneau valide : pas de 15 min, dans les horaires, hors pause du médecin */
const isAllowedAppointmentDate = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  const minuteOfDay = date.getHours() * 60 + date.getMinutes();
  const outsideHours = minuteOfDay <= 7 * 60 + 45 || minuteOfDay >= DAY_END;
  return !Number.isNaN(date.getTime())
    && date.getMinutes() % SLOT === 0
    && date.getSeconds() === 0
    && minuteOfDay <= GRID_END
    && (outsideHours || (minuteOfDay >= DAY_START && minuteOfDay < DAY_END))
    && !(minuteOfDay >= BREAK_START && minuteOfDay < BREAK_END);
};
const isOutsideBusinessHours = (date) => {
  const minuteOfDay = date.getHours() * 60 + date.getMinutes();
  return minuteOfDay < DAY_START || minuteOfDay >= DAY_END;
};

/* Use the RH-proposed time while it awaits validation, then keep it as the confirmed time. */
const effective = (r) => toDate(r.validation_date || r.rdv_manager);
/* An appointment remains pending until validation_rh is explicitly set to true. */
const statusOf = (r) => (r.validation_rh ? "ok" : "pending");
const displayStatusOf = (r) => {
  if (!r.validation_rh) return "pending";
  if (r.retour) return "returned";
  if (r.aller_ostie) return "waitingReturn";
  return "ok";
};

const STATUS = {
  pending:      { label: "En attente de validation RH", bg: "#FFF0D6", fg: "#8A4B08", dot: "#D88716" },
  ok:            { label: "Validé par RH", bg: "#DCEBFA", fg: "#174D7A", dot: "#3478B9" },
  waitingReturn: { label: "En attente de retour à Ostie", bg: "#FFF4C2", fg: "#705B00", dot: "#C2A000" },
  returned:      { label: "Retour à Ostie", bg: "#DDF3E7", fg: "#0E6B3D", dot: "#1F9D63" },
};

/* ---------- Design tokens ---------- */
const T = {
  ink: "#0F2B33",
  inkSoft: "#40595F",
  muted: "#6B8086",
  line: "#E3EBE9",
  lineStrong: "#CBD8D5",
  bg: "#F4F7F6",
  teal: "#0F6B73",
  tealDark: "#0B565D",
  tealSoft: "#E3F3F2",
  green: "#1B8A57",
  red: "#C8372D",
  shadowSm: "0 1px 2px rgba(15,43,51,.06)",
  shadowMd: "0 6px 20px rgba(15,43,51,.08)",
  font: "'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif",
};

export default function Consultation({ token, role, username, onLogout }) {
  const today = madagascarNow();
  const [now, setNow] = useState(() => madagascarNow());
  const [rdvs, setRdvs] = useState([]);
  const [blockedSlots, setBlockedSlots] = useState([]);
  const [manageSlots, setManageSlots] = useState(false);
  const [presence, setPresence] = useState(null);
  const [presenceDraft, setPresenceDraft] = useState(null);
  const [presenceCommentDraft, setPresenceCommentDraft] = useState(null);
  const [presenceEditorOpen, setPresenceEditorOpen] = useState(false);
  const [selected, setSelected] = useState(dayKey(today));
  const [dayView, setDayView] = useState(false);
  const [view, setView] = useState("calendar"); // calendar | dashboard
  const [dashboardFrom, setDashboardFrom] = useState("");
  const [dashboardTo, setDashboardTo] = useState("");
  const [dashboardList, setDashboardList] = useState("all");
  const [dashboardPage, setDashboardPage] = useState(0);
  const [matriculeSearch, setMatriculeSearch] = useState("");
  const [sideTab, setSideTab] = useState("pending");
  /* Panneau de droite réductible (mémorisé dans le navigateur) */
  const [sideOpen, setSideOpen] = useState(() => {
    try { return window.localStorage.getItem("rdv-side-open") !== "0"; } catch { return true; }
  });
  const toggleSide = () => setSideOpen((open) => {
    try { window.localStorage.setItem("rdv-side-open", open ? "0" : "1"); } catch { /* stockage indisponible */ }
    return !open;
  });
  const [modal, setModal] = useState(null); // {type:"create", date, urgent} | {type:"detail", id}
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [confirmation, setConfirmation] = useState(null);
  useNotificationSound(error || toast);
  const rdvSnapshot = useRef(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(madagascarNow()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  /* ---------- API ---------- */
  const load = useCallback(async (notifyChanges = false) => {
    if (role === "collaborateur") return;
    let res;
    try {
      res = await fetch(`${API}/rdv`, { headers: { Authorization: `Bearer ${token}` } });
    } catch (e) {
      console.error("fetch /rdv a échoué :", e);
      setError("Impossible de joindre l'API (http://localhost:8000) : backend arrêté ou CORS non configuré.");
      return;
    }
    if (res.status === 401) {
      onLogout("Votre session a expiré. Veuillez vous reconnecter.");
      return;
    }
    if (!res.ok) {
      setError(`L'API a répondu ${res.status} sur GET /rdv.`);
      return;
    }

    let data;
    try { data = await res.json(); }
    catch { setError("Réponse de l'API illisible (JSON invalide)."); return; }
    if (!Array.isArray(data)) {
      console.error("Réponse inattendue :", data);
      setError("Format de réponse inattendu : une liste de rendez-vous était attendue.");
      return;
    }

    const good = [], bad = [];
    data.forEach((r) => (Number.isNaN(effective(r).getTime()) ? bad : good).push(r));
    if (bad.length) console.warn("RDV à date illisible :", bad);

    const currentSnapshot = new Map(good.map((r) => [r.id, r]));
    const previousSnapshot = rdvSnapshot.current;
    if (notifyChanges && previousSnapshot) {
      const changes = [];
      currentSnapshot.forEach((current, id) => {
        const previous = previousSnapshot.get(id);
        if (!previous) {
          changes.push(`Nouveau rendez-vous ajouté : ${current.matricule}.`);
        } else if (previous.validation_rh !== current.validation_rh && current.validation_rh) {
          changes.push(`Le RH a validé le rendez-vous de ${current.matricule}.`);
        } else if (previous.validation_date !== current.validation_date && current.validation_date) {
          changes.push(
            !current.validation_rh && !previous.validation_date
              ? `Le RH a reproposé une heure pour ${current.matricule}.`
              : `Le rendez-vous de ${current.matricule} a été décalé dans le planning.`
          );
        } else if (!previous.retour && current.retour) {
          changes.push(`Le retour de ${current.matricule} a été enregistré.`);
        } else if (previous.o_n !== current.o_n) {
          changes.push(`L'autorisation de ${current.matricule} a été mise à jour.`);
        } else if (
          previous.rdv_manager !== current.rdv_manager
          || previous.raison !== current.raison
          || previous.urgent !== current.urgent
          || previous.lieu_consultation !== current.lieu_consultation
          || previous.resultat !== current.resultat
          || previous.nombre_jour_absence !== current.nombre_jour_absence
          || previous.type_consultation !== current.type_consultation
          || previous.retour_ostie !== current.retour_ostie
        ) {
          changes.push(`Le rendez-vous de ${current.matricule} a été modifié.`);
        }
      });
      previousSnapshot.forEach((previous, id) => {
        if (!currentSnapshot.has(id)) changes.push(`Le rendez-vous de ${previous.matricule} a été supprimé.`);
      });
      if (changes.length) {
        const shown = changes.slice(0, 3).join(" ");
        setToast(changes.length > 3 ? `${shown} Et ${changes.length - 3} autre(s) changement(s).` : shown);
      }
    }
    rdvSnapshot.current = currentSnapshot;
    setRdvs(good); // les RDV invalides ne polluent ni le calendrier, ni les tris
    try {
      const presenceResponse = await fetch(`${API}/presence`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (presenceResponse.status === 401) {
        onLogout("Votre session a expiré. Veuillez vous reconnecter.");
        setPresence(null);
        return;
      }
      if (!presenceResponse.ok) {
        throw new Error(`L'API a répondu ${presenceResponse.status} sur GET /presence.`);
      }
      const presenceData = await readApiJson(presenceResponse, "présence");
      if (
        typeof presenceData.people_at_ostie !== "number"
        || typeof presenceData.calculated_people_at_ostie !== "number"
        || typeof presenceData.manual_presence !== "boolean"
        || !(presenceData.manual_presence_comment === null || typeof presenceData.manual_presence_comment === "string")
      ) {
        throw new Error("Format de réponse inattendu pour le compteur de présence.");
      }
      setPresence(presenceData);
    } catch (presenceError) {
      setError(presenceError.message);
      return;
    }
    setError(bad.length ? `${bad.length} rendez-vous ignorés : date illisible (voir la console).` : "");
  }, [token, role, onLogout, setRdvs, setPresence]);
  usePolling(
    () => {
      if (!token || role === "collaborateur") {
        rdvSnapshot.current = null;
        return;
      }
      return load(true);
    },
    15_000,
    Boolean(token),
  );

  const call = async (url, method, body) => {
    const res = await fetch(`${API}${url}`, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      if (res.status === 401) onLogout();
      throw new Error(typeof j.detail === "string" ? j.detail : "Action refusée par le serveur");
    }
    await load();
  };
  const guard = async (fn, successMessage, closeModal = true) => {
    try {
      await fn();
      if (closeModal) setModal(null);
      setToast(successMessage);
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  };

  const createRdv = (f) => guard(() => call("/rdv", "POST", {
    matricule: f.matricule.trim(),
    rdv_manager: toApiDateTime(f.rdv_manager),
    raison: f.raison,
    planning_jour_j_debut: f.planning_jour_j_debut,
    planning_jour_j_fin: f.planning_jour_j_fin,
    planning_jour_j1_debut: f.planning_jour_j1_debut,
    planning_jour_j1_fin: f.planning_jour_j1_fin,
    urgent: !!f.urgent,
    lieu_consultation: f.lieu_consultation,
  }), "Le rendez-vous a été créé.");
  const validate = (id, ok, newDate) => guard(() => call(`/rdv/${id}/validation-rh`, "PUT", {
    validation_rh: ok,
    validation_date: ok ? null : toApiDateTime(newDate),
  }), ok ? "Le rendez-vous a été validé par le RH." : "La nouvelle heure a été proposée. Le rendez-vous reste en attente de validation RH.");
  const setAllerOstie = (id, allerOstie) => guard(
    () => call(`/rdv/${id}/aller-ostie`, "PUT", { aller_ostie: allerOstie }),
    allerOstie
      ? "La venue à RH pour récupérer le billet a été confirmée."
      : "La confirmation de venue à RH a été annulée.",
    false
  );
  const remove = (id) => {
    const rdv = rdvs.find((item) => item.id === id);
    return guard(
      () => call(`/rdv/${id}`, "DELETE"),
      rdv?.validation_rh ? "Le rendez-vous a été annulé." : "Le rendez-vous a été supprimé."
    );
  };
  const requestDelete = (id) => {
    const rdv = rdvs.find((item) => item.id === id);
    const action = rdv?.validation_rh ? "Annuler" : "Supprimer";
    setConfirmation({
      title: `${action} ce rendez-vous ?`,
      message: `Le rendez-vous de ${rdv?.matricule || "ce collaborateur"} sera ${rdv?.validation_rh ? "annulé" : "supprimé"}.`,
      confirmLabel: `${action} le rendez-vous`,
      cancelLabel: "Conserver le rendez-vous",
      onConfirm: () => void remove(id),
    });
  };
  const markReturned = (id, data) => guard(
    () => call(`/rdv/${id}/retour`, "PUT", data),
    "Le retour et son résultat ont été enregistrés."
  );
  const saveManualPresence = () => guard(async () => {
    const enteredValue = (
      presenceDraft ?? (presence?.manual_presence ? String(presence.people_at_ostie) : "")
    ).trim();
    const peopleCount = enteredValue === "" ? null : Number(enteredValue);
    if (peopleCount !== null && (!Number.isInteger(peopleCount) || peopleCount < 0)) {
      throw new Error("Saisissez un nombre entier positif ou laissez le champ vide pour revenir au calcul automatique.");
    }
    const comment = presenceCommentDraft ?? presence?.manual_presence_comment ?? "";
    if (peopleCount === null && comment.trim()) {
      throw new Error("Saisissez d’abord un nombre de personnes pour enregistrer son commentaire.");
    }
    await call("/presence", "PUT", { people_count: peopleCount, comment });
    setPresenceDraft(null);
    setPresenceCommentDraft(null);
  }, presenceDraft?.trim() ? "Le nombre réel de personnes à Ostie a été mis à jour." : "Le compteur automatique est rétabli.");

  /* ---------- Données dérivées ---------- */
  const searchTerm = matriculeSearch.trim().toLocaleLowerCase();
  const matchesMatricule = useCallback(
    (r) => !searchTerm || String(r.matricule || "").toLocaleLowerCase().includes(searchTerm),
    [searchTerm]
  );
  const canManageReturnRdv = useCallback((r) => {
    return (role === "rh" || role === "production" || role === "support")
      && dayKey(effective(r)) >= dayKey(now);
  }, [role, now]);
  /* Tous les RDV par date, indépendamment du filtre de statut */
  const allByDay = useMemo(() => {
    const m = {};
    rdvs.forEach((r) => { (m[dayKey(effective(r))] ||= []).push(r); });
    Object.values(m).forEach((a) => a.sort((x, y) => effective(x) - effective(y)));
    return m;
  }, [rdvs]);
  /* Créneaux occupés : "YYYY-MM-DDTHH:MM" → liste de RDV (date effective, tous statuts) */
  const takenBySlot = useMemo(() => {
    const m = new Map();
    rdvs.forEach((r) => {
      const k = slotKey(effective(r));
      m.set(k, [...(m.get(k) || []), r]);
    });
    return m;
  }, [rdvs]);
  const blockedBySlot = useMemo(
    () => new Map(blockedSlots.map((blockedSlot) => [slotKey(toDate(blockedSlot.slot_start)), blockedSlot])),
    [blockedSlots]
  );
  /* Nombre de rendez-vous Antenne sur le créneau (hors RDV ignoreId). */
  const slotCount = useCallback(
    (date, ignoreId) => (takenBySlot.get(slotKey(date)) || []).filter((r) => r.id !== ignoreId && isAntennaRdv(r)).length,
    [takenBySlot]
  );
  /* Le panneau Rendez-vous suit le jour sélectionné dans le planning. */
  const pendingList = useMemo(
    () => rdvs.filter((r) => (
      dayKey(effective(r)) === selected
      && statusOf(r) === "pending"
      && matchesMatricule(r)
    )).sort((a, b) => effective(a) - effective(b)),
    [rdvs, matchesMatricule, selected]
  );
  const validatedList = useMemo(
    () => rdvs.filter((r) => (
      dayKey(effective(r)) === selected
      && r.validation_rh
      && matchesMatricule(r)
    )).sort((a, b) => effective(b) - effective(a)),
    [rdvs, matchesMatricule, selected]
  );
  const goTo = (r) => {
    const d = effective(r);
    const dateKey = dayKey(d);
    if (dateKey >= dayKeyOffset(dayKey(now), -1) && dateKey <= dayKeyOffset(dayKey(now), 2)) {
      setSelected(dateKey);
    }
    setModal({ type: "detail", id: r.id });
  };
  /* KPI : uniquement les RDV du jour sélectionné (aujourd'hui par défaut) */
  const counts = useMemo(() => {
    const dayRdvs = (allByDay[selected] || []).filter(matchesMatricule);
    const c = { all: dayRdvs.length, pending: 0, ok: 0 };
    dayRdvs.forEach((r) => c[statusOf(r)]++);
    return c;
  }, [allByDay, selected, matchesMatricule]);
  const returnCounts = useMemo(() => {
    const todayKey = dayKey(now);
    const checkedIn = rdvs.filter((r) => (
      r.validation_rh
      && r.aller_ostie
      && dayKey(effective(r)) === todayKey
      && effective(r) <= now
    ));
    const notReturned = checkedIn.filter((r) => !r.retour);
    return {
      atOstie: new Set(notReturned.map((r) => String(r.matricule))).size,
      waitingReturn: notReturned.length,
      returned: checkedIn.filter((r) => r.retour).length,
    };
  }, [rdvs, now]);
  const dashboardRangeInvalid = Boolean(dashboardFrom && dashboardTo && dashboardFrom > dashboardTo);
  const dashboardRdvs = useMemo(() => {
    if (dashboardRangeInvalid) return [];
    return rdvs.filter((r) => {
      const date = dayKey(effective(r));
      return (!dashboardFrom || date >= dashboardFrom) && (!dashboardTo || date <= dashboardTo);
    });
  }, [rdvs, dashboardFrom, dashboardTo, dashboardRangeInvalid]);
  const dashboardCutoff = useMemo(() => {
    const endDate = dashboardTo || dashboardFrom;
    if (!endDate || endDate >= dayKey(now)) return now;
    return new Date(`${endDate}T23:59:59.999`);
  }, [dashboardFrom, dashboardTo, now]);
  const dashboardNotReturned = useMemo(() => {
    const people = new Map();
    dashboardRdvs.forEach((r) => {
      const appointment = effective(r);
      if (
        !r.validation_rh
        || !r.aller_ostie
        || appointment > dashboardCutoff
        || returnedBy(r, dashboardCutoff)
      ) return;
      const key = String(r.matricule);
      const previous = people.get(key);
      if (!previous || effective(previous) < appointment) people.set(key, r);
    });
    return people;
  }, [dashboardRdvs, dashboardCutoff]);
  const dashboardReturned = useMemo(
    () => dashboardRdvs.filter((r) => (
      r.validation_rh
      && r.aller_ostie
      && effective(r) <= dashboardCutoff
      && returnedBy(r, dashboardCutoff)
    )),
    [dashboardRdvs, dashboardCutoff]
  );
  const dashboardMetrics = useMemo(() => {
    const confirmed = dashboardRdvs.filter((r) => r.validation_rh);
    const resultCounts = { consultation: 0, RM: 0, M: 0 };
    dashboardRdvs.forEach((r) => {
      if (!r.validation_rh || !r.validation_date) return;
      if (r.resultat === "consultation") resultCounts.consultation += 1;
      else if (r.resultat === "RM") resultCounts.RM += 1;
      else if (r.resultat === "M") resultCounts.M += 1;
    });
    return {
      appointments: dashboardRdvs.length,
      confirmed: confirmed.length,
      pending: dashboardRdvs.filter((r) => statusOf(r) === "pending").length,
      notReturned: dashboardNotReturned.size,
      waitingReturn: dashboardNotReturned.size,
      returned: dashboardReturned.length,
      ...resultCounts,
    };
  }, [dashboardRdvs, dashboardNotReturned, dashboardCutoff, dashboardReturned]);
  const dashboardPeople = useMemo(() => {
    const people = { consultation: new Map(), RM: new Map(), M: new Map(), notReturned: dashboardNotReturned };
    dashboardRdvs.forEach((r) => {
      if (!r.validation_rh || !r.validation_date) return;
      const key = String(r.matricule);
      const appointment = effective(r);
      if (["consultation", "RM", "M"].includes(r.resultat)) {
        const group = r.resultat === "consultation" ? "consultation" : r.resultat;
        const previous = people[group].get(key);
        if (!previous || effective(previous) < appointment) people[group].set(key, r);
      }
    });
    return people;
  }, [dashboardRdvs, dashboardNotReturned]);
  const dashboardListItems = useMemo(() => {
    if (dashboardList === "confirmed") {
      return dashboardRdvs.filter((r) => r.validation_rh);
    }
    if (dashboardList === "pending") {
      return dashboardRdvs.filter((r) => !r.validation_rh);
    }
    if (dashboardList === "notReturned") {
      return [...dashboardNotReturned.values()];
    }
    if (dashboardList === "returned") {
      return dashboardReturned;
    }
    return dashboardRdvs;
  }, [dashboardList, dashboardRdvs, dashboardNotReturned, dashboardReturned]);
  const dashboardPageCount = Math.max(1, Math.ceil(dashboardListItems.length / DASHBOARD_PAGE_SIZE));
  const dashboardPageIndex = Math.min(dashboardPage, dashboardPageCount - 1);
  const dashboardPageItems = useMemo(
    () => [...dashboardListItems]
      .sort((a, b) => effective(a) - effective(b))
      .slice(
        dashboardPageIndex * DASHBOARD_PAGE_SIZE,
        dashboardPageIndex * DASHBOARD_PAGE_SIZE + DASHBOARD_PAGE_SIZE
      ),
    [dashboardListItems, dashboardPageIndex]
  );
  const selectDashboardList = (list) => {
    setDashboardList(list);
    setDashboardPage(0);
  };
  const chartByDay = useMemo(() => {
    const days = new Map();
    dashboardRdvs.forEach((r) => {
      const appointment = effective(r);
      const date = dayKey(appointment);
      if (!days.has(date)) {
        days.set(date, { appointments: 0, consultation: 0, RM: 0, M: 0 });
      }
      const totals = days.get(date);
      totals.appointments += 1;
      if (!r.validation_rh || !r.validation_date) return;
      if (!["consultation", "RM", "M"].includes(r.resultat)) return;
      totals[r.resultat === "consultation" ? "consultation" : r.resultat] += 1;
    });
    return [...days.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [dashboardRdvs]);
  const chartMax = Math.max(1, ...chartByDay.flatMap(([, totals]) => [
    totals.appointments,
    totals.consultation,
    totals.RM,
    totals.M,
  ]));
  const dashboardPresenceScoped = view === "dashboard"
    && Boolean(dashboardFrom || dashboardTo)
    && !dashboardRangeInvalid;
  const peopleAtOstieCount = dashboardPresenceScoped
    ? dashboardMetrics.notReturned
    : presence?.people_at_ostie ?? returnCounts.atOstie;
  const waitingReturnCount = dashboardPresenceScoped
    ? dashboardMetrics.waitingReturn
    : returnCounts.waitingReturn;
  const returnedCount = dashboardPresenceScoped
    ? dashboardMetrics.returned
    : returnCounts.returned;

  const weekDays = useMemo(() => {
    const selectedDate = new Date(`${selected}T00:00`);
    const mondayOffset = (selectedDate.getDay() + 6) % 7;
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(selectedDate);
      date.setDate(selectedDate.getDate() - mondayOffset + index);
      return date;
    });
  }, [selected]);
  const todayKey = dayKey(now);
  const plannerDays = useMemo(
    () => [-1, 0, 1, 2].map((offset) => new Date(`${dayKeyOffset(todayKey, offset)}T00:00`)),
    [todayKey]
  );
  const plannerWeekStarts = useMemo(() => [...new Set(plannerDays.map((day) => {
    const monday = new Date(day);
    monday.setDate(day.getDate() - ((day.getDay() + 6) % 7));
    return dayKey(monday);
  }))], [plannerDays]);
  const loadBlockedSlots = useCallback(async () => {
    if (!token || !["rh", "production"].includes(role)) return;
    const allBlockedSlots = [];
    for (const weekStart of plannerWeekStarts) {
      const response = await fetch(
        `${API}/blocked-slots?week_start=${encodeURIComponent(weekStart)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (response.status === 401) {
        onLogout("Votre session a expiré. Veuillez vous reconnecter.");
        return;
      }
      if (!response.ok) {
        throw new Error(`L'API a répondu ${response.status} sur GET /blocked-slots.`);
      }
      const data = await readApiJson(response, "créneaux bloqués");
      if (!Array.isArray(data) || data.some((item) => typeof item.id !== "number" || !item.slot_start)) {
        throw new Error("Format de réponse inattendu pour les créneaux bloqués.");
      }
      allBlockedSlots.push(...data);
    }
    setBlockedSlots(allBlockedSlots);
  }, [token, role, plannerWeekStarts, onLogout, setBlockedSlots]);
  usePolling(
    async () => {
      if (!token || !["rh", "production"].includes(role)) return;
      await loadBlockedSlots().catch((loadError) => setError(loadError.message));
    },
    15_000,
    Boolean(token) && ["rh", "production"].includes(role),
  );
  const changeBlockedSlot = async (date) => {
    const key = slotKey(date);
    const existing = blockedBySlot.get(key);
    const dateLabel = `${date.toLocaleDateString("fr-FR")} à ${hhmm(date)}`;
    setConfirmation({
      title: existing ? "Réouvrir ce créneau ?" : "Bloquer ce créneau ?",
      message: existing
        ? `Le créneau du ${dateLabel} sera de nouveau disponible.`
        : `Le créneau du ${dateLabel} sera bloqué. Les rendez-vous déjà enregistrés resteront inchangés.`,
      confirmLabel: existing ? "Réouvrir le créneau" : "Bloquer le créneau",
      cancelLabel: "Retour",
      onConfirm: () => void guard(async () => {
        if (existing) {
          await call(`/blocked-slots/${existing.id}`, "DELETE");
        } else {
          await call("/blocked-slots", "POST", { slot_start: toApiDateTime(date) });
        }
        await loadBlockedSlots();
      }, existing ? "Le créneau a été réouvert." : "Le créneau est bloqué."),
    });
  };
  const calendarMin = dayKeyOffset(dayKey(now), -1);
  const calendarMax = dayKeyOffset(dayKey(now), 2);
  const shiftCalendar = (amount) => {
    const date = new Date(`${selected}T00:00`);
    date.setDate(date.getDate() + amount);
    const next = dayKey(date);
    if (next >= calendarMin && next <= calendarMax) setSelected(next);
  };
  const goToday = () => {
    setSelected(dayKey(now));
    setDayView(true);
    setMatriculeSearch("");
  };

  /* Ouvre la création sur le premier créneau avec une place libre (sinon 08:00) */
  const openCreate = (key, location = "antenne") => {
    if (role !== "production" && role !== "rh" && role !== "support") return;
    const appointmentDay = key < dayKey(now) ? dayKey(now) : key;
    const [y, m, d] = appointmentDay.split("-").map(Number);
    let start = DAY_START;
    if (location === "antenne") {
      for (let mins = DAY_START; mins < DAY_END; mins += SLOT) {
        const dt = new Date(y, m - 1, d, Math.floor(mins / 60), mins % 60);
        if (isAllowedAppointmentDate(dt) && slotCount(dt) < CAPACITY && !isPastSlot(dt) && !blockedBySlot.has(slotKey(dt))) { start = mins; break; }
      }
    }
    setModal({ type: "create", urgent: false, lieu_consultation: location, date: toInput(new Date(y, m - 1, d, Math.floor(start / 60), start % 60)) });
  };
  const current = modal?.type === "detail" ? rdvs.find((r) => r.id === modal.id) : null;
  const isProduction = role === "production";
  const isRh = role === "rh";
  const isSupport = role === "support";

  if (role === "collaborateur") {
    return <CollaboratorAvailability token={token} onLogout={onLogout} />;
  }

  return (
    <div className="rdv-page" style={{ ...S.page, height: "100%" }}>
      <style>{CONSULTATION_STYLES}</style>

      <header style={S.header}>
        <div>
          <h1 style={{ ...S.h1, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span className="rdv-page-title">Consultation</span>
            <span className={`rdv-role-badge ${isProduction ? "production" : isSupport ? "support" : "rh"}`}>
              <span className="rdv-role-dot" aria-hidden="true" />
              {isProduction ? "Production" : isSupport ? "SUPPORT" : "RH"}
            </span>
          </h1>
          <p style={S.sub}>Connecté : {username} · {isSupport ? "Consultation, création, suivi et gestion comme Production" : isProduction ? "Consultation, création ; gestion le week-end, annulation/suppression à tout moment" : "Consultation, création et gestion RH"}</p>
        </div>
        <div className="rdv-header-buttons" style={S.headerBtns}>
          <div className="rdv-segmented">
            <Seg value={view} onChange={setView} options={[["calendar", "Planning J-1 à J+2"], ["dashboard", "Dashboard"]]} />
          </div>
          {(role === "rh" || role === "production" || role === "support") && (
            <button style={S.primary} onClick={() => openCreate(selected)}>+ Nouveau rendez-vous</button>
          )}
        </div>
      </header>

      <RhInformationAccess />
      {toast && <div className="rdv-toast" style={S.toast} role="status" aria-live="polite">{toast}</div>}
      {error && <div style={S.error} role="alert">{error} <button style={S.link} onClick={() => setError("")}>Fermer</button></div>}

      {/* Résumé du jour sélectionné */}
      {view !== "dashboard" && <div className="rdv-kpi-row" style={S.kpiRow}>
        <span style={S.statsCaption}>
          Rendez-vous du {new Date(`${selected}T00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}
        </span>
        <input
          style={S.searchInput}
          type="search"
          value={matriculeSearch}
          onChange={(event) => setMatriculeSearch(event.target.value)}
          placeholder="Rechercher par matricule"
          aria-label="Filtrer les rendez-vous par matricule"
        />
        <div className="rdv-stats" style={S.stats}>
          <Stat label="Tous" n={counts.all} dot="#14343B" />
          {Object.entries(STATUS).map(([k, s]) => (
            <Stat key={k} label={s.label} n={counts[k]} dot={s.dot} />
          ))}
        </div>
      </div>}
      <section className="rdv-return-dashboard" style={S.returnDashboard} aria-label="Présence et suivi des retours">
        <span style={S.returnDashboardTitle}>{dashboardPresenceScoped ? "Présence à Ostie · période filtrée" : "Présence à Ostie"}</span>
        <div className="rdv-return-metrics" style={S.returnMetrics}>
          <div className="rdv-presence-count" role="status" aria-live="polite">
            <span className="rdv-presence-count-number">{peopleAtOstieCount}</span>
            <span className="rdv-presence-count-label">
              {dashboardPresenceScoped ? "Personnes à Ostie sur la période" : "Personnes à Ostie maintenant"}
              <span className="rdv-presence-count-source">
                {dashboardPresenceScoped
                  ? "Calcul selon les rendez-vous de la période"
                  : presence?.manual_presence ? "Nombre réel saisi par RH" : "Comptage automatique"}
              </span>
            </span>
          </div>
          <ReturnMetric label="En attente de retour" n={waitingReturnCount} color="#9B285A" background="#FCE4EF" />
          <ReturnMetric label="Déjà retournés" n={returnedCount} color="#0E6B3D" background="#DDF3E7" />
        </div>
        {presence?.manual_presence && presence.manual_presence_comment && (
          <div className="rdv-urgent-presence" role="alert" aria-live="assertive">
            <span className="rdv-urgent-icon"><Icon name="warning" size={22} /></span>
            <span>MESSAGE URGENT — {presence.manual_presence_comment}</span>
          </div>
        )}
        {isRh && (
          <>
            <button
              type="button"
              className="rdv-presence-editor-toggle"
              style={S.ghost}
              aria-expanded={presenceEditorOpen}
              aria-controls="rdv-presence-editor"
              onClick={() => setPresenceEditorOpen((open) => !open)}
            >
              {presenceEditorOpen ? "Fermer les réglages de présence" : "Modifier la présence"}
            </button>
            {presenceEditorOpen && (
              <div id="rdv-presence-editor" className="rdv-presence-editor">
                <label style={S.label}>
                  Nombre réel de personnes actuellement en consultation
                  <input
                    style={S.input}
                    type="number"
                    min="0"
                    step="1"
                    value={presenceDraft ?? (presence?.manual_presence ? String(presence.people_at_ostie) : "")}
                    onChange={(event) => setPresenceDraft(event.target.value)}
                    placeholder={`Automatique : ${presence?.calculated_people_at_ostie ?? returnCounts.atOstie}`}
                  />
                </label>
                <label style={S.label}>
                  Commentaire associé (facultatif)
                  <textarea
                    style={S.input}
                    maxLength={500}
                    rows={2}
                    value={presenceCommentDraft ?? presence?.manual_presence_comment ?? ""}
                    onChange={(event) => setPresenceCommentDraft(event.target.value)}
                    placeholder="Ex. inclut les visiteurs d'autres entités"
                  />
                </label>
                <button type="button" style={S.primary} onClick={saveManualPresence}>
                  Mettre à jour le nombre
                </button>
                {presence?.manual_presence && (
                  <button
                    type="button"
                    style={S.ghost}
                    onClick={() => {
                      void guard(
                        async () => {
                          await call("/presence", "PUT", { people_count: null, comment: null });
                          setPresenceDraft(null);
                          setPresenceCommentDraft(null);
                        },
                        "Le compteur automatique est rétabli."
                      );
                    }}
                  >
                    Revenir au calcul automatique
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {view === "calendar" ? (
        <div className="rdv-layout" style={S.layout}>
          <section className="rdv-cal" style={S.calendar} aria-label={dayView ? "Planning de la journée" : "Planning de J-1 à J+2"}>
            <div className="rdv-calendar-bar" style={S.calBar}>
              <h2 style={S.month}>{dayView
                ? cap(weekDays.find((day) => dayKey(day) === selected)?.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) || "")
                : `${plannerDays[0].toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} – ${plannerDays[3].toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}`}</h2>
              <div className="rdv-calendar-controls">
                <button style={S.ghost} onClick={() => shiftCalendar(-1)} disabled={selected <= calendarMin} aria-label="Jour précédent">‹</button>
                <button style={S.ghost} onClick={goToday} disabled={dayView && selected === dayKey(now)}>Aujourd'hui</button>
                <button style={S.ghost} onClick={() => shiftCalendar(1)} disabled={selected >= calendarMax} aria-label="Jour suivant">›</button>
                {dayView && <button style={S.ghost} onClick={() => setDayView(false)}>Vue globale J-1 à J+2</button>}
                {isRh && (
                  <button
                    type="button"
                    style={manageSlots ? S.ok : S.ghost}
                    aria-pressed={manageSlots}
                    onClick={() => setManageSlots((currentMode) => !currentMode)}
                  >
                    {manageSlots ? "Terminer la gestion" : "Gérer les créneaux"}
                  </button>
                )}
              </div>
            </div>
            <WeekTimeline
              weekDays={plannerDays}
              dayView={dayView}
              selected={selected}
              takenBySlot={takenBySlot}
              blockedBySlot={blockedBySlot}
              matriculeSearch={matriculeSearch}
              canCreate={isProduction || isRh || isSupport}
              canManageSlots={isRh}
              manageSlots={manageSlots}
              onToggleBlockedSlot={changeBlockedSlot}
              onSelect={setSelected}
              onPick={(date, urgent, location) => setModal({ type: "create", date: toInput(date), urgent: !!urgent, lieu_consultation: location || "antenne" })}
              onOpen={(id) => setModal({ type: "detail", id })}
            />
          </section>

          <aside className={`rdv-side${sideOpen ? "" : " is-collapsed"}`} style={sideOpen ? S.side : S.sideCollapsed}>
            {sideOpen ? (<>
            <div style={S.sideHead}>
              <span style={S.sideHeadTitle}>Rendez-vous</span>
              <button type="button" style={S.collapseBtn} onClick={toggleSide} title="Réduire le panneau" aria-label="Réduire le panneau" aria-expanded="true">»</button>
            </div>
            <div style={S.sideTabs} role="tablist" aria-label="Listes de rendez-vous">
              <button
                type="button"
                role="tab"
                aria-selected={sideTab === "pending"}
                style={{ ...S.sideTab, ...(sideTab === "pending" ? S.sideTabActive : {}), color: "#9A6200" }}
                onClick={() => setSideTab("pending")}
              >
                En attente RH ({pendingList.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sideTab === "returns"}
                style={{ ...S.sideTab, ...(sideTab === "returns" ? S.sideTabActive : {}), color: "#0F7F85" }}
                onClick={() => setSideTab("returns")}
              >
                Suivi des retours ({validatedList.length})
              </button>
            </div>
            {sideTab === "pending" ? (
              <div style={S.sideList} role="tabpanel">
                {pendingList.length === 0 ? (
                  <div style={S.empty}>Aucun rendez-vous en attente.</div>
                ) : pendingList.map((r) => (
                  <Row key={r.id} r={r} showDate onOpen={() => goTo(r)} onStatusClick={() => goTo(r)} />
                ))}
              </div>
            ) : (
              <div style={S.sideList} role="tabpanel">
                {validatedList.length === 0 ? (
                  <div style={S.empty}>Aucun rendez-vous validé par le RH.</div>
                ) : validatedList.map((r) => (
                  <Row
                    key={r.id}
                    r={r}
                    showDate
                    showReturn
                    onOpen={() => setModal({ type: "detail", id: r.id })}
                    onMarkReturned={canManageReturnRdv(r) ? () => setModal({ type: "detail", id: r.id, returnEditing: true }) : undefined}
                  />
                ))}
              </div>
            )}
            </>) : (
            <button type="button" style={S.sideRail} onClick={toggleSide} title="Développer le panneau des rendez-vous" aria-label="Développer le panneau des rendez-vous" aria-expanded="false">
              <span style={S.collapseBtnInner}>«</span>
              <span style={S.railBadge} title="En attente RH">{pendingList.length}</span>
              <span style={S.railLabel}>Rendez-vous</span>
            </button>
            )}
          </aside>
        </div>
      ) : (
        <section className="rdv-dashboard-panel" style={{ ...S.calendar, display: "block", padding: 20, overflow: "auto" }} aria-label="Tableau de bord des résultats">
          <div className="rdv-dashboard-heading" style={S.dashboardHeading}>
            <div>
              <h2 style={{ ...S.sideTitle, margin: "0 0 4px" }}>Tableau de bord</h2>
              <p style={S.dashboardPeriod}>{dashboardFrom || dashboardTo
                ? `Rendez-vous du ${dashboardFrom || "sans limite"} au ${dashboardTo || "sans limite"}`
                : "Toutes les dates de rendez-vous"}</p>
            </div>
            <div className="rdv-dashboard-filters" style={S.dashboardFilters}>
              <label style={S.dashboardDateLabel}>Du
                <input style={S.dashboardDateInput} type="date" value={dashboardFrom} max={dashboardTo || undefined} onChange={(event) => { setDashboardFrom(event.target.value); setDashboardPage(0); }} />
              </label>
              <label style={S.dashboardDateLabel}>Au
                <input style={S.dashboardDateInput} type="date" value={dashboardTo} min={dashboardFrom || undefined} onChange={(event) => { setDashboardTo(event.target.value); setDashboardPage(0); }} />
              </label>
              {(dashboardFrom || dashboardTo) && (
                <button style={S.ghost} onClick={() => { setDashboardFrom(""); setDashboardTo(""); setDashboardPage(0); }}>Effacer le filtre</button>
              )}
            </div>
          </div>
          {dashboardRangeInvalid && <div style={S.error} role="alert">La date de début doit être antérieure ou égale à la date de fin.</div>}
          <div style={S.dashboardMetrics}>
            <DashboardMetric label="Rendez-vous" value={dashboardMetrics.appointments} color="#1457A6" onClick={() => selectDashboardList("all")} selected={dashboardList === "all"} />
            <DashboardMetric label="Confirmés par RH" value={dashboardMetrics.confirmed} color="#0E6B3D" onClick={() => selectDashboardList("confirmed")} selected={dashboardList === "confirmed"} />
            <DashboardMetric label="En attente RH" value={dashboardMetrics.pending} color="#9A6200" onClick={() => selectDashboardList("pending")} selected={dashboardList === "pending"} />
            <DashboardMetric label="Personnes à Ostie" value={dashboardMetrics.notReturned} color="#C62828" onClick={() => selectDashboardList("notReturned")} selected={dashboardList === "notReturned"} />
            <DashboardMetric label="En attente de retour" value={dashboardMetrics.waitingReturn} color="#9B285A" onClick={() => selectDashboardList("notReturned")} selected={dashboardList === "notReturned"} />
            <DashboardMetric label="RDV déjà retournés" value={dashboardMetrics.returned} color="#078A86" onClick={() => selectDashboardList("returned")} selected={dashboardList === "returned"} />
            <DashboardMetric label="Consultation" value={dashboardMetrics.consultation} color="#0F6B73" />
            <DashboardMetric label="Collaborateurs en RM" value={uniquePeople(dashboardRdvs,"RM")} color="#7652A5" />
            <DashboardMetric label="Collaborateurs en assistance" value={uniquePeople(dashboardRdvs,"M")} color="#C26A18" />
            <DashboardMetric label="Jours de repos médical" value={durationTotal(dashboardRdvs,"RM").toLocaleString("fr-FR")} color="#7652A5" />
            <DashboardMetric label="Jours d’assistance" value={durationTotal(dashboardRdvs,"M").toLocaleString("fr-FR")} color="#0F6B73" />
          </div>
          <DailyDashboard rows={dashboardRdvs} getDate={dashboardDate} from={dashboardFrom} to={dashboardTo} onOpen={id=>setModal({type:"detail",id})} />
          <section style={S.dashboardListPanel} aria-label="Liste des rendez-vous de la période">
            <div style={S.dashboardListHeading}>
              <h3 style={S.dashboardSectionTitle}>
                {dashboardList === "confirmed" ? "Rendez-vous confirmés par RH"
                  : dashboardList === "pending" ? "Rendez-vous en attente RH"
                    : dashboardList === "notReturned" ? "Personnes sans retour"
                      : dashboardList === "returned" ? "Rendez-vous déjà retournés"
                        : "Tous les rendez-vous"}
                {" "}({dashboardListItems.length})
              </h3>
              <div className="rdv-dashboard-pagination" style={S.dashboardPagination} aria-label="Pagination des rendez-vous">
                <button
                  type="button"
                  style={S.ghost}
                  disabled={dashboardPageIndex === 0}
                  onClick={() => setDashboardPage(dashboardPageIndex - 1)}
                >
                  Précédent
                </button>
                <span>
                  {dashboardListItems.length
                    ? `${dashboardPageIndex * DASHBOARD_PAGE_SIZE + 1}–${Math.min((dashboardPageIndex + 1) * DASHBOARD_PAGE_SIZE, dashboardListItems.length)}`
                    : "0"}
                  {" / "}{dashboardListItems.length} · Page {dashboardPageIndex + 1}/{dashboardPageCount}
                </span>
                <button
                  type="button"
                  style={S.ghost}
                  disabled={dashboardPageIndex >= dashboardPageCount - 1}
                  onClick={() => setDashboardPage(dashboardPageIndex + 1)}
                >
                  Suivant
                </button>
              </div>
            </div>
            {dashboardListItems.length ? (
              <div className="rdv-dashboard-table-wrap">
                <table className="rdv-dashboard-table" style={S.table}>
                  <thead><tr>{["Matricule", "Date et heure", "Motif", "Statut"].map((heading) => <th key={heading} style={S.th}>{heading}</th>)}</tr></thead>
                  <tbody>
                    {dashboardPageItems.map((r) => (
                      <tr key={r.id} style={{ cursor: "pointer" }} onClick={() => setModal({ type: "detail", id: r.id })}>
                        <td style={S.td}><b>{r.matricule}</b></td>
                        <td style={S.td}>{fmt(effective(r))}</td>
                        <td style={S.td}>{(r.raison || "—").split(" : Planning J :", 1)[0]}</td>
                        <td style={S.td}><Badge s={displayStatusOf(r)} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p style={S.empty}>Aucun rendez-vous dans cette liste pour la période sélectionnée.</p>}
          </section>
          <div className="rdv-dashboard-body" style={S.dashboardBody}>
            <section className="rdv-dashboard-chart" style={S.chartPanel} aria-label="Courbe d'évolution des rendez-vous et résultats">
              <h3 style={S.dashboardSectionTitle}>Évolution des rendez-vous et des résultats</h3>
              {chartByDay.length
                ? <DashboardChart data={chartByDay} maxValue={chartMax} />
                : <p style={S.empty}>Aucun rendez-vous pour la période sélectionnée.</p>}
            </section>
            <aside className="rdv-dashboard-aside" style={S.peopleAside} aria-label="Personnes concernées par les résultats et retours">
              <h3 style={S.dashboardSectionTitle}>Personnes concernées</h3>
              <PeopleGroup title="En consultation" people={dashboardPeople.consultation} color="#D6A400" background="#FFF7D6" />
              <PeopleGroup title="En repos médical" people={dashboardPeople.RM} color="#7652A5" background="#F0E9FA" showAbsenceDays />
              <PeopleGroup title="En assistance maternelle/paternelle" people={dashboardPeople.M} color="#8A542A" background="#F5EADF" showAbsenceDays />
              <PeopleGroup title="Pas encore retournées sur la période" people={dashboardPeople.notReturned} color="#C62828" background="#FBE1DE" />
            </aside>
          </div>
        </section>
      )}

      {modal?.type === "create" && (
        <CreateModal
          initialDate={modal.date}
          initialUrgent={!!modal.urgent}
          initialLocation={modal.lieu_consultation || "antenne"}
          slotCount={slotCount}
          isBlockedSlot={(date) => blockedBySlot.has(slotKey(date))}
          onClose={() => setModal(null)}
          onSave={createRdv}
        />
      )}
      {current && (
        <DetailModal r={current} role={role} returnEditing={!!modal.returnEditing} onClose={() => setModal(null)} onValidate={validate} onDelete={requestDelete} onSetAllerOstie={setAllerOstie} onMarkReturned={markReturned} />
      )}
      <ConfirmDialog
        open={Boolean(confirmation)}
        title={confirmation?.title}
        message={confirmation?.message}
        confirmLabel={confirmation?.confirmLabel}
        cancelLabel={confirmation?.cancelLabel}
        onCancel={() => setConfirmation(null)}
        onConfirm={() => {
          const action = confirmation?.onConfirm;
          setConfirmation(null);
          if (action) action();
        }}
      />
    </div>
  );
}

function CollaboratorAvailability({ token, onLogout }) {
  const [weekStart, setWeekStart] = useState(() => {
    const date = madagascarNow();
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    return dayKey(date);
  });
  const [slotsByDay, setSlotsByDay] = useState({});
  const [peopleAtOstie, setPeopleAtOstie] = useState(0);
  const [manualPresence, setManualPresence] = useState(false);
  const [manualPresenceComment, setManualPresenceComment] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [appointmentsOpen, setAppointmentsOpen] = useState(() => {
    try { return window.localStorage.getItem("rdv-collaborator-appointments-open") !== "0"; } catch { return true; }
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const toggleAppointments = () => setAppointmentsOpen((open) => {
    try { window.localStorage.setItem("rdv-collaborator-appointments-open", open ? "0" : "1"); } catch { /* stockage indisponible */ }
    return !open;
  });

  useEffect(() => {
    let active = true;
    const loadAvailability = async () => {
      try {
        const response = await fetch(
          `${API}/availability?week_start=${encodeURIComponent(weekStart)}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (response.status === 401) {
          if (active) onLogout("Votre session a expiré. Veuillez vous reconnecter.");
          return;
        }
        if (!response.ok) {
          throw new Error(`Impossible de charger les heures libres (HTTP ${response.status}).`);
        }
        const data = await readApiJson(response, "disponibilités");
        const grouped = {};
        data.available_slots.forEach((value) => {
          const [date, time] = value.split("T");
          (grouped[date] ||= []).push(time.slice(0, 5));
        });
        const appointmentsResponse = await fetch(`${API}/collaborator/appointments`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (appointmentsResponse.status === 401) {
          if (active) onLogout("Votre session a expiré. Veuillez vous reconnecter.");
          return;
        }
        if (!appointmentsResponse.ok) {
          throw new Error(`Impossible de charger les rendez-vous à venir (HTTP ${appointmentsResponse.status}).`);
        }
        const upcomingAppointments = await readApiJson(appointmentsResponse, "rendez-vous à venir");
        if (!Array.isArray(upcomingAppointments)) {
          throw new Error("Format de réponse inattendu pour les rendez-vous à venir.");
        }
        if (active) {
          setSlotsByDay(grouped);
          setPeopleAtOstie(data.people_at_ostie);
          setManualPresence(data.manual_presence);
          setManualPresenceComment(data.manual_presence_comment);
          setAppointments(upcomingAppointments);
          setError("");
        }
      } catch (loadError) {
        if (active) setError(loadError.message);
      } finally {
        if (active) setLoading(false);
      }
    };

    const initialLoad = window.setTimeout(() => {
      if (!active) return;
      setLoading(true);
      void loadAvailability();
    }, 0);
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadAvailability();
    }, 60_000);
    return () => {
      active = false;
      window.clearTimeout(initialLoad);
      window.clearInterval(timer);
    };
  }, [token, weekStart, onLogout]);

  const shiftWeek = (amount) => {
    const next = new Date(`${weekStart}T00:00:00`);
    next.setDate(next.getDate() + amount * 7);
    setWeekStart(dayKey(next));
  };
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(`${weekStart}T00:00:00`);
    date.setDate(date.getDate() + index);
    return date;
  });

  return (
    <main className="app-module-content rdv-page" style={{ ...S.collaboratorPage, height: "100%", minHeight: 0 }}>
      <style>{CONSULTATION_STYLES}</style>
      <header style={S.collaboratorHeader}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <h1 style={S.h1}>Heures libres pour Ostie</h1>
        </div>
      </header>
      <RhInformationAccess />
      <section style={S.collaboratorPanel}>
        <div className="rdv-collaborator-presence" role="status" aria-live="polite">
          <span className="rdv-presence-count-number">{peopleAtOstie}</span>
          <span className="rdv-collaborator-presence-label">
            {peopleAtOstie > 1 ? "personnes sont" : "personne est"} actuellement en consultation
            <span className="rdv-presence-count-source">
              {manualPresence ? "Nombre réel saisi par RH" : "Comptage automatique"}
            </span>
          </span>
        </div>
        {manualPresence && manualPresenceComment && (
          <div className="rdv-urgent-presence" role="alert" aria-live="assertive" style={{ marginBottom: 16 }}>
            <span className="rdv-urgent-icon"><Icon name="warning" size={22} /></span>
            <span>MESSAGE URGENT — {manualPresenceComment}</span>
          </div>
        )}
        <div className={`rdv-collaborator-layout${appointmentsOpen ? "" : " is-sidebar-collapsed"}`}>
          <div className="rdv-collaborator-slots">
            <div className="rdv-collaborator-calendar-bar">
              <h2 style={S.month}>
                {days[0].toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}
                {" – "}
                {days[6].toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}
              </h2>
              <div className="rdv-collaborator-calendar-controls">
                <button style={S.ghost} onClick={() => shiftWeek(-1)} aria-label="Semaine précédente">‹</button>
                <button
                  style={S.ghost}
                  onClick={() => {
                    const date = madagascarNow();
                    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
                    setWeekStart(dayKey(date));
                  }}
                >
                  Cette semaine
                </button>
                <button style={S.ghost} onClick={() => shiftWeek(1)} aria-label="Semaine suivante">›</button>
              </div>
            </div>
            {error && <div style={S.error} role="alert">{error}</div>}
            {loading && <p style={S.empty}>Chargement des heures libres…</p>}
            {!loading && !error && (
              <div className="rdv-availability-grid">
                {days.map((date) => {
                  const key = dayKey(date);
                  const daySlots = slotsByDay[key] || [];
                  const isToday = key === dayKey(madagascarNow());
                  return (
                    <section key={key} className={`rdv-availability-day${isToday ? " is-today" : ""}`}>
                      <div className="rdv-availability-day-header">
                        <h3>
                          {cap(JOURS[(date.getDay() + 6) % 7])} {date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}
                        </h3>
                        {isToday && <span className="rdv-availability-today">Aujourd’hui</span>}
                      </div>
                      <span className="rdv-availability-count">{daySlots.length} créneau{daySlots.length !== 1 ? "x" : ""}</span>
                      {daySlots.length ? (
                        <div className="rdv-availability-times" aria-label={`${daySlots.length} créneaux libres`}>
                          {daySlots.map((time) => <span key={`${key}-${time}`} className="rdv-availability-time">{time}</span>)}
                        </div>
                      ) : (
                        <p className="rdv-availability-empty">Aucun créneau libre</p>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </div>
          <aside className={`rdv-collaborator-appointments${appointmentsOpen ? "" : " is-collapsed"}`} aria-label="Rendez-vous à venir">
            {appointmentsOpen ? (
              <>
                <div className="rdv-collaborator-appointments-head">
                  <h2 className="rdv-collaborator-appointments-title">
                    Rendez-vous à venir <span className="rdv-collaborator-appointments-count">{appointments.length}</span>
                  </h2>
                  <button
                    className="rdv-collaborator-side-toggle"
                    type="button"
                    onClick={toggleAppointments}
                    title="Réduire le panneau des rendez-vous"
                    aria-label="Réduire le panneau des rendez-vous"
                    aria-expanded="true"
                  >
                    »
                  </button>
                </div>
                <div className="rdv-collaborator-appointments-list" id="rdv-collaborator-appointments-list">
                  {appointments.length ? appointments.map((rdv) => {
                    const hasProposedTime = rdv.validation_date
                      && toDate(rdv.validation_date).getTime() !== toDate(rdv.rdv_manager).getTime();
                    const status = rdv.validation_rh
                      ? hasProposedTime ? "Validé RH — heure proposée" : "Validé RH"
                      : hasProposedTime
                        ? "En attente de validation RH — heure proposée"
                        : "En attente de validation RH";
                    return (
                      <article key={rdv.id} className="rdv-collaborator-appointment-card">
                        <div>
                          <b>{rdv.matricule}</b>
                          <span style={{ display: "block", color: T.ink }}>{fmt(effective(rdv))}</span>
                        </div>
                        <span style={{ color: hasProposedTime ? "#C62828" : "#52635F", fontWeight: 700 }}>
                          {status}
                        </span>
                      </article>
                    );
                  }) : <p style={S.empty}>Aucun rendez-vous à venir.</p>}
                </div>
              </>
            ) : (
              <button
                className="rdv-collaborator-side-rail"
                type="button"
                onClick={toggleAppointments}
                title="Afficher mes rendez-vous"
                aria-label={`Afficher les rendez-vous à venir (${appointments.length})`}
                aria-expanded="false"
              >
                <span className="rdv-collaborator-side-rail-arrow" aria-hidden="true">«</span>
                <span className="rdv-collaborator-side-rail-count">{appointments.length}</span>
                <span className="rdv-collaborator-side-rail-label">Mes rendez-vous</span>
              </button>
            )}
          </aside>
        </div>
      </section>
    </main>
  );
}

/* ---------- Petits composants ---------- */
function Seg({ value, onChange, options }) {
  return (
    <div style={S.seg}>
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} style={value === v ? S.segOn : S.segOff}>{l}</button>
      ))}
    </div>
  );
}
function Stat({ label, n, dot }) {
  return (
    <span style={{ ...S.stat, borderColor: "#D9E1DE", background: "#EEF3F1", boxShadow: "none", cursor: "default" }}>
      <span style={{ ...S.dot, background: dot }} />
      <span style={S.statN}>{n}</span>
      <span style={S.statL}>{label}</span>
    </span>
  );
}
function ReturnMetric({ label, n, color, background }) {
  return (
    <div className="rdv-return-metric" style={{ ...S.returnMetric, background, color }}>
      <span style={{ ...S.dot, background: color }} />
      <span style={{ ...S.returnMetricN, color }}>{n}</span>
      <span style={{ ...S.returnMetricLabel, color }}>{label}</span>
    </div>
  );
}
function DashboardMetric({ label, value, color, onClick, selected = false }) {
  const content = <>
    <span style={S.dashboardMetricValue}>{value}</span>
    <span style={S.dashboardMetricLabel}>{label}</span>
  </>;
  return onClick ? (
    <button
      type="button"
      className="consult-metric"
      aria-pressed={selected}
      onClick={onClick}
      style={{ ...S.dashboardMetric, ...S.dashboardMetricButton, background: `linear-gradient(145deg,#fff,${color}24)`, ...(selected ? S.dashboardMetricSelected : {}) }}
    >
      {content}
    </button>
  ) : (
    <article className="consult-metric" style={{ ...S.dashboardMetric, background: `linear-gradient(145deg,#fff,${color}24)` }}>{content}</article>
  );
}
function DashboardChart({ data, maxValue }) {
  const width = 920;
  const height = 360;
  const margin = { top: 24, right: 24, bottom: 58, left: 64 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const x = (index) => margin.left + (data.length === 1 ? plotWidth / 2 : (index / (data.length - 1)) * plotWidth);
  const y = (value) => margin.top + plotHeight - (value / maxValue) * plotHeight;
  const series = [
    { key: "appointments", label: "Nombre de RDV", color: "#0F6B73" },
    { key: "consultation", label: "Consultation", color: "#D6A400" },
    { key: "RM", label: "Repos médical", color: "#7652A5" },
    { key: "M", label: "Assistante maternelle/paternelle", color: "#8A542A" },
  ];
  const labelIndexes = [...new Set(Array.from({ length: Math.min(data.length, 7) }, (_, index) => (
    Math.round(index * (data.length - 1) / (Math.min(data.length, 7) - 1 || 1))
  )))];
  const ticks = 4;
  return (
    <div>
      <div style={S.chartLegend}>
        {series.map((item) => (
          <span key={item.key} style={S.chartLegendItem}>
            <span style={{ ...S.chartLegendSwatch, background: item.color }} />
            {item.label}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} style={S.chartSvg} role="img" aria-label="Évolution du nombre de rendez-vous, consultations, repos médicaux et assistances maternelles ou paternelles selon la date">
        {Array.from({ length: ticks + 1 }, (_, index) => {
          const fraction = index / ticks;
          const gridY = margin.top + plotHeight * fraction;
          const tickValue = Math.round(maxValue * (1 - fraction));
          return (
            <g key={`grid-${index}`}>
              <line x1={margin.left} x2={width - margin.right} y1={gridY} y2={gridY} stroke="#E4EBE8" />
              <text x={margin.left - 10} y={gridY + 4} textAnchor="end" fill="#5B6F6C" fontSize="11">{tickValue}</text>
            </g>
          );
        })}
        <line x1={margin.left} x2={margin.left} y1={margin.top} y2={margin.top + plotHeight} stroke="#9AA9A5" />
        <line x1={margin.left} x2={width - margin.right} y1={margin.top + plotHeight} y2={margin.top + plotHeight} stroke="#9AA9A5" />
        <text x="18" y={margin.top + plotHeight / 2} transform={`rotate(-90 18 ${margin.top + plotHeight / 2})`} textAnchor="middle" fill="#14343B" fontSize="11">Nombre de RDV</text>
        {series.map((item) => {
          const points = data.map(([, values], index) => `${x(index)},${y(values[item.key])}`).join(" ");
          return (
            <g key={item.key}>
              <polyline points={points} fill="none" stroke={item.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              {data.map(([date, values], index) => (
                <circle key={`${item.key}-${date}`} cx={x(index)} cy={y(values[item.key])} r="3.5" fill="#fff" stroke={item.color} strokeWidth="2">
                  <title>{`${new Date(`${date}T00:00`).toLocaleDateString("fr-FR")}: ${item.label} — ${values[item.key]}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
        {labelIndexes.map((index) => {
          const [date] = data[index];
          return (
            <text key={date} x={x(index)} y={margin.top + plotHeight + 22} textAnchor="middle" fill="#5B6F6C" fontSize="10">
              {new Date(`${date}T00:00`).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })}
            </text>
          );
        })}
        <text x={margin.left + plotWidth / 2} y={height - 8} textAnchor="middle" fill="#14343B" fontSize="11">Date du rendez-vous</text>
      </svg>
    </div>
  );
}
function PeopleGroup({ title, people, color, background, showAbsenceDays = false }) {
  const entries = [...people.values()].sort((a, b) => String(a.matricule).localeCompare(String(b.matricule)));
  return (
    <section style={{ ...S.peopleGroup, borderLeftColor: color, background }}>
      <h4 style={{ ...S.peopleGroupTitle, color }}>{title} ({entries.length})</h4>
      {entries.length
        ? <ul style={S.peopleList}>{entries.map((rdv) => (
          <li key={`${title}-${rdv.id}`} style={S.peopleItem}>
            <b>
              {rdv.matricule}
              {showAbsenceDays && <span style={{ color: "#C62828" }}> ({rdv.nombre_jour_absence ?? "?"} jours)</span>}
            </b>
            <span>{new Date(`${dayKey(effective(rdv))}T00:00`).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })}</span>
          </li>
        ))}</ul>
        : <p style={S.peopleEmpty}>Aucune personne</p>}
    </section>
  );
}
function Badge({ s }) {
  const t = STATUS[s];
  return <span style={{ ...S.badge, background: t.bg, color: t.fg }}><span style={{ ...S.dot, background: t.dot }} />{t.label}</span>;
}
function Row({ r, onOpen, onStatusClick, onMarkReturned, showDate, showReturn = false }) {
  const d = effective(r);
  return (
    <div style={S.row}>
      <button style={S.rowMain} onClick={onOpen} aria-label={`Ouvrir le rendez-vous de ${r.matricule}`}>
        <span style={{ ...S.rowTime, width: showDate ? 64 : 46 }}>
          {showDate && <span style={{ display: "block", fontSize: 12, color: "#5B6F6C", fontWeight: 400 }}>{pad(d.getDate())}/{pad(d.getMonth() + 1)}</span>}
          {hhmm(d)}
        </span>
      </button>
      <button
        style={S.rowInfo}
        onClick={onOpen}
        title={`Ouvrir le rendez-vous de ${r.matricule}`}
      >
        <span>
          <b>{r.matricule}</b>
          {r.urgent && <span style={{ ...S.urgentTag, marginLeft: 6 }}>Urgent</span>}
          <span style={{ display: "block", color: "#5B6F6C", fontSize: 12 }}>{r.raison || "Sans motif"}</span>
          {showReturn && (r.aller_ostie || r.retour) && (
            <span style={{ display: "block", color: r.retour ? "#0E6B3D" : "#C62828", fontSize: 12, marginTop: 2, fontWeight: 600 }}>
              {r.retour
                ? `Retour enregistré${r.date_retour ? ` à ${hhmm(toDate(r.date_retour))}` : ""}${r.retour_ostie ? ` · Ostie : ${timeValue(r.retour_ostie)}` : ""}`
                : "Pas encore de retour"}
            </span>
          )}
        </span>
      </button>
      {!(showReturn && r.retour) && (
        onStatusClick
          ? (
            <button
              type="button"
              style={{ ...S.badge, ...S.badgeButton, background: STATUS[displayStatusOf(r)].bg, color: STATUS[displayStatusOf(r)].fg }}
              onClick={onStatusClick}
              aria-label={`Afficher le rendez-vous de ${r.matricule}`}
            >
              <span style={{ ...S.dot, background: STATUS[displayStatusOf(r)].dot }} />{STATUS[displayStatusOf(r)].label}
            </button>
          )
          : <Badge s={displayStatusOf(r)} />
      )}
      {showReturn && r.aller_ostie && onMarkReturned && (
        <label style={S.returnCheck} title={r.retour ? "Retour enregistré" : "Cocher quand le collaborateur est revenu"}>
          <input
            type="checkbox"
            checked={!!r.retour}
            disabled={!!r.retour || effective(r) > madagascarNow()}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => {
              if (event.target.checked) onMarkReturned();
            }}
            aria-label={`Confirmer le retour de ${r.matricule}`}
          />
          <span>Retour</span>
        </label>
      )}
    </div>
  );
}

/* Planning horaire : une colonne par jour et une ligne par créneau de 15 minutes. */
function WeekTimeline({
  weekDays,
  selected,
  dayView,
  takenBySlot,
  blockedBySlot,
  matriculeSearch,
  canCreate,
  canManageSlots,
  manageSlots,
  onToggleBlockedSlot,
  onSelect,
  onPick,
  onOpen,
}) {
  const boxRef = useRef(null);
  const visibleDays = dayView ? weekDays.filter((day) => dayKey(day) === selected) : weekDays;
  const rows = [];
  const countByDay = new Map();
  const searchTerm = matriculeSearch.trim().toLocaleLowerCase();
  const matchesMatricule = (r) => !searchTerm || String(r.matricule || "").toLocaleLowerCase().includes(searchTerm);
  takenBySlot.forEach((appointments) => appointments.forEach((r) => {
    if (!matchesMatricule(r)) return;
    const key = dayKey(effective(r));
    countByDay.set(key, (countByDay.get(key) || 0) + 1);
  }));
  for (let m = 0; m <= GRID_END; m += SLOT) {
    rows.push({ m, isBreak: m >= BREAK_START && m < BREAK_END });
  }
  useEffect(() => {
    const box = boxRef.current;
    if (box) {
      const businessHoursRow = box.querySelector(`[data-minute="${DAY_START}"]`);
      if (businessHoursRow) {
        const rowTop = businessHoursRow.getBoundingClientRect().top;
        const boxTop = box.getBoundingClientRect().top;
        box.scrollTop = Math.max(0, box.scrollTop + rowTop - boxTop - 58);
      } else {
        box.scrollTop = 0;
      }
    }
  }, [dayView, weekDays]);

  return (
    <div style={S.tlWrap}>
      <div ref={boxRef} style={S.weekScroll}>
        <div className={`rdv-week-grid${dayView ? " is-day-view" : ""}`} style={{
          ...S.weekGrid,
          gridTemplateColumns: `68px repeat(${visibleDays.length}, minmax(0, 1fr))`,
          minWidth: dayView ? 260 : 1050,
        }}>
          <div style={S.weekCorner}>Heure</div>
          {visibleDays.map((day) => {
            const key = dayKey(day);
            const count = countByDay.get(key) || 0;
            return (
              <button
                key={key}
                style={{ ...S.weekDayHead, ...(key === dayKey(madagascarNow()) ? S.weekToday : {}), ...(key === selected ? S.weekDaySelected : {}) }}
                onClick={() => onSelect(key)}
              >
                <span>{cap(JOURS[(day.getDay() + 6) % 7])}</span>
                <b>{day.getDate()} {MOIS[day.getMonth()].slice(0, 3)}</b>
                <small>({count} RDV)</small>
              </button>
            );
          })}
          {rows.map(({ m, isBreak }) => {
            const dateTime = new Date(2000, 0, 1, Math.floor(m / 60), m % 60);
            const onHour = m % 60 === 0;
            return (
              <Fragment key={m}>
                <div
                  data-minute={m}
                  style={{
                    ...S.weekTime,
                    ...(isOutsideBusinessHours(dateTime) ? S.weekTimeOutsideHours : {}),
                    borderTop: onHour ? "1px solid #CBD6D2" : "1px dashed #E4EBE8",
                  }}
                >
                  {hhmm(dateTime)}
                </div>
                {isBreak ? (
                  <div style={{ ...S.weekBreak, gridColumn: `span ${visibleDays.length}` }}>{m === BREAK_START ? "Pause du médecin — aucun rendez-vous" : ""}</div>
                ) : visibleDays.map((day) => {
                  const date = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(m / 60), m % 60);
                  const taken = takenBySlot.get(slotKey(date)) || [];
                  const antennaTaken = taken.filter(isAntennaRdv);
                  const blockedSlot = blockedBySlot.get(slotKey(date));
                  const past = isPastSlot(date);
                  const todayColumn = dayKey(day) === dayKey(madagascarNow());
                  const outsideHours = isOutsideBusinessHours(date);
                  const places = past ? 0 : Math.max(0, CAPACITY - antennaTaken.length);
                  const canUrgent = !past && antennaTaken.length >= CAPACITY && antennaTaken.length < MAX_URGENT;
                  return (
                    <div
                      key={`${dayKey(day)}-${m}`}
                      style={{
                        ...S.weekCell,
                        ...(outsideHours ? S.weekCellOutsideHours : {}),
                        ...(todayColumn ? S.weekCellToday : {}),
                        borderTop: onHour ? "1px solid #CBD6D2" : "1px dashed #E4EBE8",
                      }}
                    >
                      {taken.filter(matchesMatricule).map((r) => {
                        const st = STATUS[displayStatusOf(r)];
                        return (
                          <button
                            key={r.id}
                            className="rdv-week-appointment"
                            style={{ ...S.weekAppointment, background: st.bg, color: st.fg, borderLeftColor: st.dot }}
                            title={`${r.matricule} — ${st.label}${r.urgent ? " — urgent" : ""}`}
                            onClick={() => onOpen(r.id)}
                          >
                            <span style={S.weekAppointmentTop}>
                              <b>{r.matricule}</b>
                              <span style={{ ...S.locationTag, ...(!isAntennaRdv(r) ? S.otherLocationTag : {}) }}>
                                {isAntennaRdv(r) ? `Antenne${r.urgent ? " · Urgent" : ""}` : "Autres"}
                              </span>
                            </span>
                            <span>{st.label}{r.urgent ? " · Urgent" : ""}</span>
                          </button>
                        );
                      })}
                      {blockedSlot && (
                        <div style={S.weekBlocked} role="status">
                          Nouvelles réservations bloquées — OSTIE complet
                        </div>
                      )}
                      {canManageSlots && manageSlots && (
                        <button
                          type="button"
                          style={blockedSlot ? S.weekUnblock : S.weekBlock}
                          disabled={past}
                          onClick={() => onToggleBlockedSlot(date)}
                          aria-label={`${blockedSlot ? "Réouvrir" : "Bloquer"} le créneau du ${date.toLocaleDateString("fr-FR")} à ${hhmm(date)}`}
                        >
                          {blockedSlot ? "Réouvrir" : "Bloquer"}
                        </button>
                      )}
                      {canCreate && !blockedSlot && !past && (
                        <div style={S.weekActions}>
                          {places > 0 && (
                            <button
                              className="rdv-slot-btn"
                              style={S.weekFree}
                              title={`${places} place${places > 1 ? "s" : ""} libre${places > 1 ? "s" : ""} en Antenne`}
                              onClick={() => onPick(date, false, "antenne")}
                            >
                              + Antenne <span style={S.weekFreeCount}>{places} libre{places > 1 ? "s" : ""}</span>
                            </button>
                          )}
                          {canUrgent && (
                            <button className="rdv-slot-btn" style={S.weekUrgent} onClick={() => onPick(date, true, "antenne")}>+ Urgent</button>
                          )}
                          <button className="rdv-slot-btn" style={S.weekOther} onClick={() => onPick(date, false, "autres")}>+ Autres</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Modal({ title, onClose, children }) {
  useEffect(() => {
    const h = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div style={S.overlay} onClick={onClose}>
      <div className="rdv-modal" style={S.modal} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div style={S.modalHead}>
          <h3 style={{ margin: 0, fontSize: 19 }}>{title}</h3>
          <button style={S.iconClose} onClick={onClose} aria-label="Fermer"><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function CreateModal({ initialDate, initialUrgent, initialLocation, slotCount, isBlockedSlot, onClose, onSave }) {
  const [initDay, initTime = "08:00"] = initialDate.split("T");
  /* Arrondit une heure au quart d'heure inférieur */
  const snap = (t) => {
    const [h, m] = t.split(":").map(Number);
    return `${pad(h)}:${pad(Math.floor(m / SLOT) * SLOT)}`;
  };
  const [f, setF] = useState({
    matricule: "",
    day: initDay,
    time: snap(initTime),
    raison: "",
    raisonAutre: "",
    planning_jour_j_debut: "08:00",
    planning_jour_j_fin: "14:00",
    planning_jour_j1_debut: "13:00",
    planning_jour_j1_fin: "18:00",
    urgent: initialUrgent,
    lieu_consultation: initialLocation,
  });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  /* Créneaux de 15 min d'une journée : un créneau complet n'est choisissable qu'en mode urgent */
  const slotOptions = (day, urgent, location) => {
    const opts = [];
    for (let m = 0; m <= GRID_END; m += SLOT) {
      if (m >= BREAK_START && m < BREAK_END) continue; // pause du médecin : pas proposé
      const value = `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
      const date = new Date(`${day}T${value}`);
      const count = location === "antenne" ? slotCount(date) : 0;
      const blocked = isBlockedSlot(date);
      const full = count >= CAPACITY;
      const maxed = count >= MAX_URGENT;
      const past = isPastSlot(date);
      const note = blocked
        ? " — bloqué par le RH"
        : past
        ? " — passé"
        : maxed
          ? ` — complet (${count}/${MAX_URGENT})`
          : full
            ? (urgent ? ` — ${count}/${CAPACITY}, urgent (${MAX_URGENT}ᵉ place)` : " — complet")
            : count > 0 ? ` — ${count}/${CAPACITY}` : "";
      opts.push({ value, note, disabled: blocked || past || maxed || (full && !urgent) });
    }
    return opts;
  };
  const options = slotOptions(f.day, f.urgent, f.lieu_consultation);

  /* Garde l'heure si elle reste disponible, sinon prend la première heure disponible */
  const pickTime = (day, urgent, time, location) => {
    const opts = slotOptions(day, urgent, location);
    const keep = opts.find((o) => o.value === time && !o.disabled);
    return keep ? keep.value : (opts.find((o) => !o.disabled)?.value ?? time);
  };
  const onDay = (day) => setF({ ...f, day, time: pickTime(day, f.urgent, f.time, f.lieu_consultation) });
  const onUrgent = (urgent) => setF({ ...f, urgent, time: pickTime(f.day, urgent, f.time, f.lieu_consultation) });
  const onLocation = (location) => setF({
    ...f,
    lieu_consultation: location,
    urgent: location === "antenne" ? f.urgent : false,
    time: pickTime(f.day, location === "antenne" ? f.urgent : false, f.time, location),
  });

  const submit = async (e) => {
    e.preventDefault();
    const raison = f.raison === "Autres" ? f.raisonAutre.trim() : f.raison;
    if (!raison) {
      setFormError("Le motif est obligatoire.");
      return;
    }
    const rdv_manager = `${f.day}T${f.time}`;
    const date = new Date(rdv_manager);
    if (!isAllowedAppointmentDate(date)) {
      setFormError("Choisissez un créneau de 15 minutes entre 00 h 00 et 23 h 00, hors pause du médecin (11 h 45 à 13 h 30).");
      return;
    }
    if (isPastSlot(date)) {
      setFormError("Ce créneau est déjà passé. Choisissez une heure à venir.");
      return;
    }
    if (isBlockedSlot(date)) {
      setFormError("Ce créneau est bloqué par le RH car l'OSTIE est bondé.");
      return;
    }
    if (f.lieu_consultation === "antenne" && slotCount(date) >= MAX_URGENT) {
      setFormError(`Ce créneau est complet, même en urgence (${MAX_URGENT} personnes maximum).`);
      return;
    }
    if (f.lieu_consultation === "antenne" && !f.urgent && slotCount(date) >= CAPACITY) {
      setFormError(`Ce créneau est complet (${CAPACITY} personnes). Cochez « Cas urgent » pour ajouter une ${MAX_URGENT}ᵉ personne.`);
      return;
    }
    setFormError("");
    setBusy(true);
    await onSave({
      matricule: f.matricule,
      rdv_manager,
      raison,
      planning_jour_j_debut: f.planning_jour_j_debut,
      planning_jour_j_fin: f.planning_jour_j_fin,
      planning_jour_j1_debut: f.planning_jour_j1_debut,
      planning_jour_j1_fin: f.planning_jour_j1_fin,
      urgent: f.urgent,
      lieu_consultation: f.lieu_consultation,
    });
    setBusy(false);
  };

  return (
    <Modal title={f.urgent ? "Nouveau rendez-vous urgent" : "Nouveau rendez-vous"} onClose={onClose}>
      <form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
        <label style={S.label}>Matricule
          <input style={S.input} value={f.matricule} required autoFocus onChange={(e) => setF({ ...f, matricule: e.target.value })} placeholder="ex. CN00123" />
        </label>
        <label style={S.label}>Lieu de consultation
          <select
            style={S.input}
            required
            value={f.lieu_consultation}
            onChange={(e) => onLocation(e.target.value)}
          >
            <option value="" disabled>Choisir un lieu</option>
            <option value="antenne">Antenne</option>
            <option value="autres">Autres</option>
          </select>
        </label>

        {f.lieu_consultation === "antenne" && (
          <label style={{ ...S.urgentBox, background: f.urgent ? "#FFF1E0" : "#F2F5F3", borderColor: f.urgent ? "#F1C48F" : "#E4EBE8" }}>
            <input type="checkbox" checked={f.urgent} onChange={(e) => onUrgent(e.target.checked)} />
            <span><b>Cas urgent</b> : autorise une {MAX_URGENT}ᵉ personne sur un créneau déjà complet ({CAPACITY} personnes)</span>
          </label>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label style={S.label}>Date
            <input style={S.input} type="date" value={f.day} min={dayKey(madagascarNow())} required onChange={(e) => onDay(e.target.value)} />
          </label>
          <label style={S.label}>Heure (par 15 min)
            <select style={S.input} value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })}>
              {options.map((o) => (
                <option key={o.value} value={o.value} disabled={o.disabled}>{o.value}{o.note}</option>
              ))}
            </select>
          </label>
        </div>
        <label style={S.label}>Motif
          <select style={S.input} required value={f.raison} onChange={(e) => setF({ ...f, raison: e.target.value, raisonAutre: "" })}>
            <option value="" disabled>Choisir un motif</option>
            <option value="Consultation Simple">Consultation Simple</option>
            <option value="Rendez-vous">Rendez-vous</option>
            <option value="Assistante maternelle">Assistante maternelle</option>
            <option value="Autres">Autres</option>
          </select>
        </label>
        {f.raison === "Autres" && (
          <label style={S.label}>Précisez le motif
            <input
              style={S.input}
              value={f.raisonAutre}
              required
              onChange={(e) => setF({ ...f, raisonAutre: e.target.value })}
              placeholder="Saisissez le motif"
            />
          </label>
        )}
        <div style={{ display: "grid", gap: 12 }}>
          {[
            {
              title: "Planning jour J",
              start: "planning_jour_j_debut",
              end: "planning_jour_j_fin",
            },
            {
              title: "Planning jour J+1",
              start: "planning_jour_j1_debut",
              end: "planning_jour_j1_fin",
            },
          ].map((planning) => (
            <section key={planning.title} style={{ display: "grid", gap: 8, padding: 12, border: `1px solid ${T.line}`, borderRadius: 12, background: "#FAFCFB" }}>
              <strong>{planning.title}</strong>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={S.label}>Heure d'entrée
                  <input
                    style={S.input}
                    type="time"
                    required
                    value={f[planning.start]}
                    onChange={(e) => setF({ ...f, [planning.start]: e.target.value })}
                  />
                </label>
                <label style={S.label}>Heure de sortie
                  <input
                    style={S.input}
                    type="time"
                    required
                    value={f[planning.end]}
                    onChange={(e) => setF({ ...f, [planning.end]: e.target.value })}
                  />
                </label>
              </div>
            </section>
          ))}
        </div>
        {formError && <div style={S.error} role="alert">{formError}</div>}
        <button style={S.primary} disabled={busy}>{busy ? "Enregistrement…" : "Proposer ce rendez-vous"}</button>
      </form>
    </Modal>
  );
}

function DetailModal({ r, role, returnEditing: showReturnForm = false, onClose, onValidate, onDelete, onSetAllerOstie, onMarkReturned }) {
  const s = displayStatusOf(r);
  const [refusing, setRefusing] = useState(false);
  const [savingAllerOstie, setSavingAllerOstie] = useState(false);
  const [returnEditing, setReturnEditing] = useState(showReturnForm);
  const [returnOutcome, setReturnOutcome] = useState({
    resultat: r.resultat || "",
    nombre_jour_absence: r.nombre_jour_absence ?? "",
    type_consultation: r.type_consultation || "",
  });
  const [retourOstie, setRetourOstie] = useState(timeValue(r.retour_ostie) || hhmm(madagascarNow()));
  const originalDate = effective(r);
  const now = madagascarNow();
  const isPastDate = dayKey(originalDate) < dayKey(now);
  const simpleConsultationTooEarly = isSimpleConsultation(r.raison) && dayKey(originalDate) > dayKey(now);
  const isWeekendAppointment = [0, 6].includes(originalDate.getDay());
  const canManage = !isPastDate && (
    role === "rh"
    || ((role === "production" || role === "support") && (isWeekendAppointment || isOutsideBusinessHours(originalDate)))
  );
  const canCancel = role === "rh" || role === "production" || role === "support";
  const canManageReturn = !r.retour && !isPastDate && (role === "rh" || role === "production" || role === "support");
  const shiftOptions = Array.from({ length: 8 }, (_, index) => (index + 1) * 15).map((minutes) => {
    const date = new Date(originalDate.getTime() + minutes * 60_000);
    const inHours = isAllowedAppointmentDate(date);
    return {
      minutes,
      date,
      allowed: inHours,
      reason: !inHours ? " (hors horaires / pause)" : "",
    };
  });
  /* Sélection initiale : le premier décalage disponible */
  const [shiftMinutes, setShiftMinutes] = useState(() => shiftOptions.find((o) => o.allowed)?.minutes ?? 15);
  const proposedDate = new Date(originalDate.getTime() + shiftMinutes * 60_000);
  const selectedOption = shiftOptions.find((o) => o.minutes === shiftMinutes);
  const confirmAllerOstie = async (event) => {
    if (!event.target.checked) return;
    setSavingAllerOstie(true);
    const saved = await onSetAllerOstie(r.id, true);
    if (!saved) setSavingAllerOstie(false);
  };

  return (
    <Modal title={`Rendez-vous — ${r.matricule}`} onClose={onClose}>
      <div style={{ display: "grid", gap: 10, marginBottom: 16 }}>
        <Badge s={s} />
        {role === "production" && s === "pending" && !canManage && !isPastDate && (
          <p style={S.pendingDecision}>En semaine et entre 08 h 00 et 16 h 45, seul le RH peut gérer ce rendez-vous.</p>
        )}
        {isPastDate && <p style={S.pendingDecision}>La date de ce rendez-vous est passée. Il peut encore être annulé tant que le billet n'a pas été récupéré.</p>}
        {simpleConsultationTooEarly && <p style={S.error} role="alert">Une « Consultation Simple » ne peut être validée qu’à la date du rendez-vous.</p>}
        <Info k="Proposé par le manager" v={fmt(r.rdv_manager)} />
        {r.validation_date && <Info k={r.validation_rh ? "Heure confirmée" : "Heure proposée par le RH — en attente de validation"} v={fmt(r.validation_date)} />}
        <Info k="Lieu de consultation" v={r.lieu_consultation || "—"} />
        <Info k="Motif" v={r.raison || "—"} />
        {r.urgent && <Info k="Cas urgent" v="Oui" />}
        <Info k="Autorisé à se rendre à Ostie" v={r.o_n ? "Oui" : "Non"} />
        {r.aller_ostie && <Info k="Venue à RH pour récupérer le billet" v="Oui" />}
        {r.validation_rh && <>
          {r.aller_ostie && <Info k="Retour à Ostie" v={<span style={{ color: r.retour ? "#0E6B3D" : "#C62828" }}>{r.retour ? "Déjà de retour" : "Pas encore de retour"}</span>} />}
          {r.date_retour && <Info k="Heure d'enregistrement du retour" v={fmt(r.date_retour)} />}
          {r.retour_ostie && <Info k="Heure réelle du retour à Ostie" v={timeValue(r.retour_ostie)} />}
          {r.resultat && <Info k="Résultat" v={resultLabel(r.resultat)} />}
          {r.nombre_jour_absence != null && <Info k="Jours d'absence" v={r.nombre_jour_absence} />}
          {r.type_consultation && <Info k="Type de consultation" v={r.type_consultation} />}
        </>}
      </div>

      <div style={S.detailActions}>
        {role === "rh" && r.validation_rh && (
          <label style={S.returnCheckbox}>
            <input
              type="checkbox"
              checked={!!r.aller_ostie}
              disabled={savingAllerOstie || !!r.aller_ostie || !!r.retour}
              onChange={confirmAllerOstie}
              aria-label={`Confirmer la venue de ${r.matricule} à RH pour récupérer le billet`}
            />
            {r.aller_ostie
              ? "Venue confirmée (validation définitive)"
              : savingAllerOstie
                ? "Enregistrement de la confirmation…"
                : "La personne est venue à RH récupérer son billet"}
          </label>
        )}
        {canManageReturn && r.validation_rh && r.aller_ostie && !r.retour && !returnEditing && (
          effective(r) <= now
            ? <button style={S.returnCheckbox} onClick={() => setReturnEditing(true)}>Marquer comme déjà de retour</button>
            : <p style={S.empty}>Le retour pourra être enregistré après l'heure du rendez-vous.</p>
        )}
        {canManage && !r.validation_rh && !r.retour && !returnEditing && refusing ? (
          <div style={{ display: "grid", gap: 10 }}>
            <label style={S.label}>Nouvelle heure (décalage de 15 à 120 minutes)
              <select
                style={S.input}
                value={shiftMinutes}
                onChange={(e) => setShiftMinutes(Number(e.target.value))}
              >
                {shiftOptions.map(({ minutes, date, allowed, reason }) => (
                  <option key={minutes} value={minutes} disabled={!allowed}>
                    +{minutes} min — {fmt(date)}{reason}
                  </option>
                ))}
              </select>
            </label>
            <p style={S.empty}>Les rendez-vous Antenne compris entre l’heure initiale et cette nouvelle heure seront regroupés avec vous. Tout dépassement de capacité (2 personnes, 3 en cas d’urgence) sera placé au prochain créneau disponible.</p>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                style={S.danger}
                disabled={!selectedOption?.allowed}
                onClick={() => onValidate(r.id, false, proposedDate)}
              >
                Confirmer la reproposition
              </button>
              <button style={S.ghost} onClick={() => setRefusing(false)}>Retour</button>
            </div>
            {!shiftOptions.some((option) => option.allowed) && (
              <div style={S.error} role="alert">Aucun décalage n'est disponible : créneaux complets, hors horaires ou pause du médecin.</div>
            )}
          </div>
        ) : canManage && !r.validation_rh && !r.retour && !returnEditing ? (
          <div style={S.rhActions}>
            {!simpleConsultationTooEarly && <button style={S.ok} onClick={() => onValidate(r.id, true)}>Valider</button>}
            <button style={S.danger} onClick={() => setRefusing(true)}>Refuser et reproposer</button>
          </div>
        ) : null}
        {canCancel && !r.aller_ostie && !r.retour && !returnEditing && !refusing && (
          <button
            style={{ ...S.dangerOutline, marginLeft: "auto" }}
            onClick={() => onDelete(r.id)}
          >
            {r.validation_rh ? "Annuler le rendez-vous" : "Supprimer le rendez-vous"}
          </button>
        )}
      </div>
      {canManageReturn && returnEditing && r.validation_rh && r.aller_ostie && !r.retour && (
        <form
          style={S.outcomeForm}
          onSubmit={(event) => {
            event.preventDefault();
            onMarkReturned(r.id, {
              resultat: returnOutcome.resultat,
              type_consultation: returnOutcome.type_consultation,
              retour_ostie: retourOstie,
              nombre_jour_absence: returnOutcome.resultat === "consultation"
                ? null
                : Number(returnOutcome.nombre_jour_absence),
            });
          }}
        >
          <h4 style={S.outcomeTitle}>Résultat du rendez-vous</h4>
          <label style={S.label}>Heure réelle du retour à Ostie
            <input
              style={S.input}
              type="time"
              required
              value={retourOstie}
              onChange={(event) => setRetourOstie(event.target.value)}
            />
          </label>
          <label style={S.label}>Résultat
            <select
              style={S.input}
              required
              value={returnOutcome.resultat}
              onChange={(event) => setReturnOutcome({ ...returnOutcome, resultat: event.target.value })}
            >
              <option value="" disabled>Choisir le résultat</option>
              <option value="consultation">Consultation</option>
              <option value="RM">Repos médical</option>
              <option value="M">Assistante maternelle/paternelle</option>
            </select>
          </label>
          {returnOutcome.resultat && returnOutcome.resultat !== "consultation" && (
            <label style={S.label}>Nombre de jours d'absence
              <input
                style={S.input}
                type="number"
                min="0.5"
                step="0.5"
                required
                value={returnOutcome.nombre_jour_absence}
                onChange={(event) => setReturnOutcome({ ...returnOutcome, nombre_jour_absence: event.target.value })}
              />
            </label>
          )}
          <label style={S.label}>Type de consultation
            <select
              style={S.input}
              required
              value={returnOutcome.type_consultation}
              onChange={(event) => setReturnOutcome({ ...returnOutcome, type_consultation: event.target.value })}
            >
              <option value="" disabled>Choisir le type de consultation</option>
              {returnOutcome.type_consultation && !CONSULTATION_TYPES.includes(returnOutcome.type_consultation) && (
                <option value={returnOutcome.type_consultation}>{returnOutcome.type_consultation}</option>
              )}
              {CONSULTATION_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </label>
          <div style={S.rhActions}>
            <button style={S.returnCheckbox}>Confirmer le retour</button>
            <button type="button" style={S.ghost} onClick={() => setReturnEditing(false)}>Annuler</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

const Info = ({ k, v }) => (
  <div style={{ display: "flex", justifyContent: "space-between", gap: 16, fontSize: 13.5, borderBottom: `1px solid ${T.line}`, paddingBottom: 9 }}>
    <span style={{ color: T.muted }}>{k}</span><b style={{ textAlign: "right" }}>{v}</b>
  </div>
);

/* ---------- Styles inline ---------- */
const INK = T.ink, TEAL = T.teal;
const btn = { border: "none", borderRadius: 10, cursor: "pointer", fontSize: 13.5, fontFamily: "inherit", fontWeight: 600, lineHeight: 1.2 };
const S = {
  /* Page à 100 % de la fenêtre : en-tête fixe, calendrier + aside se partagent la hauteur restante */
  page: { height: "100vh", boxSizing: "border-box", display: "flex", flexDirection: "column", overflow: "hidden", background: T.bg, color: INK, fontFamily: T.font, fontSize: 14, lineHeight: 1.5, padding: "18px clamp(14px, 2.2vw, 32px)", textAlign: "left" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14, marginBottom: 14, flexShrink: 0 },
  h1: { margin: 0, fontSize: 26, fontWeight: 800, letterSpacing: "-0.03em" },
  sub: { margin: "4px 0 0", color: T.muted, fontSize: 13 },
  headerBtns: { display: "flex", justifyContent: "flex-end", gap: 10, alignItems: "center", flexWrap: "wrap", marginLeft: "auto" },

  /* Contrôle segmenté */
  seg: { display: "flex", background: "#E6EEEC", borderRadius: 11, padding: 4, gap: 2 },
  segOn: { ...btn, padding: "8px 16px", background: "#fff", color: INK, boxShadow: "0 1px 3px rgba(15,43,51,.16)" },
  segOff: { ...btn, padding: "8px 16px", background: "transparent", color: T.inkSoft, fontWeight: 500 },

  /* Boutons */
  primary: { ...btn, padding: "11px 20px", background: `linear-gradient(180deg, #138089, ${TEAL})`, color: "#fff", boxShadow: "0 2px 6px rgba(15,107,115,.28), inset 0 1px 0 rgba(255,255,255,.18)" },
  ok: { ...btn, padding: "11px 20px", background: `linear-gradient(180deg, #23A06A, ${T.green})`, color: "#fff", boxShadow: "0 2px 6px rgba(27,138,87,.28), inset 0 1px 0 rgba(255,255,255,.18)" },
  danger: { ...btn, padding: "11px 20px", background: `linear-gradient(180deg, #D8473D, ${T.red})`, color: "#fff", boxShadow: "0 2px 6px rgba(200,55,45,.26), inset 0 1px 0 rgba(255,255,255,.16)" },
  dangerOutline: { ...btn, padding: "10px 16px", background: "#fff", color: T.red, border: "1px solid #F0B9B4" },
  ghost: { ...btn, padding: "9px 15px", background: "#fff", color: INK, border: `1px solid ${T.lineStrong}`, fontWeight: 600 },
  link: { ...btn, background: "none", color: TEAL, padding: "4px 8px", textDecoration: "underline", textUnderlineOffset: 3 },
  iconClose: { ...btn, width: 34, height: 34, padding: 0, background: "#F0F4F3", color: T.inkSoft, borderRadius: 99, fontSize: 14 },

  error: { background: "#FDECEA", color: "#8F1D14", padding: "12px 16px", borderRadius: 10, border: "1px solid #F5C6C1", marginBottom: 12, fontSize: 14, flexShrink: 0 },
  pendingDecision: { margin: 0, padding: "11px 14px", borderRadius: 10, background: "#FEF5DC", border: "1px solid #F3DDA0", color: "#7A4B00", fontSize: 13 },
  toast: { position: "fixed", top: 22, right: 22, zIndex: 10000, maxWidth: "min(440px, calc(100vw - 44px))", padding: "14px 18px", borderRadius: 12, background: "rgba(15,43,51,.96)", color: "#fff", boxShadow: "0 12px 36px rgba(0,0,0,.3)", fontSize: 14, fontWeight: 600, borderLeft: "4px solid #4FD1C5" },

  kpiRow: { display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", marginBottom: 12, flexShrink: 0 },
  stats: { display: "flex", gap: 8, flexWrap: "wrap" },
  statsCaption: { color: T.inkSoft, fontSize: 13.5, fontWeight: 600 },
  searchInput: { ...btn, width: "min(280px, 100%)", padding: "10px 14px", border: `1px solid ${T.lineStrong}`, background: "#fff", color: INK, textAlign: "left", fontWeight: 400, boxShadow: T.shadowSm },

  returnDashboard: { display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", padding: "10px 16px", marginBottom: 12, background: "#fff", border: `1px solid ${T.line}`, borderRadius: 14, boxShadow: T.shadowSm, flexShrink: 0 },
  returnDashboardTitle: { fontSize: 12, fontWeight: 800, color: T.muted, textTransform: "uppercase", letterSpacing: ".08em" },
  returnMetrics: { display: "flex", gap: 10, flexWrap: "wrap" },
  returnMetric: { display: "flex", alignItems: "center", gap: 8, padding: "7px 12px", borderRadius: 10 },
  returnMetricN: { fontWeight: 800, fontSize: 17 },
  returnMetricLabel: { fontSize: 12.5, fontWeight: 600 },
  returnDashboardHint: { fontSize: 11, color: T.muted },

  /* Dashboard */
  dashboardHeading: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap", marginBottom: 20 },
  dashboardPeriod: { margin: 0, color: T.muted, fontSize: 13 },
  dashboardFilters: { display: "flex", alignItems: "end", gap: 10, flexWrap: "wrap" },
  dashboardDateLabel: { display: "grid", gap: 5, color: T.muted, fontSize: 12, fontWeight: 600 },
  dashboardDateInput: { ...btn, padding: "9px 12px", border: `1px solid ${T.lineStrong}`, background: "#fff", color: INK, fontWeight: 400 },
  dashboardMetrics: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 14, marginBottom: 20 },
  dashboardMetric: { display: "grid", gap: 8, alignContent: "center", minHeight: 92, padding: "14px 16px", border: `1px solid ${T.line}`, borderTop: "4px solid", borderRadius: 14, background: "#fff", boxShadow: T.shadowSm },
  dashboardMetricButton: { width: "100%", color: INK, fontFamily: "inherit", textAlign: "left", cursor: "pointer" },
  dashboardMetricSelected: { boxShadow: "0 0 0 2px rgba(15,107,115,.22), 0 1px 2px rgba(15,43,51,.06)" },
  dashboardListPanel: { marginBottom: 22, padding: 16, border: `1px solid ${T.line}`, borderRadius: 14, background: "#fff", boxShadow: T.shadowSm },
  dashboardListHeading: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 },
  dashboardPagination: { display: "flex", alignItems: "center", gap: 10, color: T.muted, fontSize: 12.5 },
  dashboardMetricValue: { color: INK, fontSize: 30, lineHeight: 1, fontWeight: 800, letterSpacing: "-0.03em" },
  dashboardMetricLabel: { color: T.muted, fontSize: 12.5, lineHeight: 1.35, fontWeight: 500 },
  dashboardSectionTitle: { margin: "0 0 12px", fontSize: 16, color: INK },
  dashboardBody: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(270px, 330px)", alignItems: "start", gap: 20 },
  chartPanel: { minWidth: 0, padding: 18, border: `1px solid ${T.line}`, borderRadius: 14, background: "#fff", boxShadow: T.shadowSm },
  chartLegend: { display: "flex", flexWrap: "wrap", gap: "8px 18px", marginBottom: 10 },
  chartLegendItem: { display: "inline-flex", alignItems: "center", gap: 7, color: T.inkSoft, fontSize: 12.5, fontWeight: 500 },
  chartLegendSwatch: { width: 10, height: 10, borderRadius: 99 },
  chartSvg: { display: "block", width: "100%", minWidth: 500, overflow: "visible" },
  peopleAside: { display: "grid", gap: 12, maxHeight: "min(640px, 70vh)", overflowY: "auto", padding: 16, border: `1px solid ${T.line}`, borderRadius: 14, background: "#fff", boxShadow: T.shadowSm },
  peopleGroup: { padding: "11px 13px", borderLeft: "4px solid", borderRadius: 10 },
  peopleGroupTitle: { margin: 0, fontSize: 13, fontWeight: 700 },
  peopleList: { display: "grid", gap: 6, maxHeight: 160, overflowY: "auto", margin: "9px 0 0", padding: 0, listStyle: "none" },
  peopleItem: { display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12.5, color: INK },
  peopleEmpty: { margin: "8px 0 0", color: T.muted, fontSize: 12.5 },

  /* Pastilles de filtre */
  stat: { ...btn, display: "flex", alignItems: "center", gap: 9, padding: "8px 14px", border: "1.5px solid", color: INK, borderRadius: 999, fontWeight: 500 },
  statN: { fontWeight: 800, fontSize: 15 },
  statL: { color: T.inkSoft, fontSize: 12.5 },
  dot: { width: 8, height: 8, borderRadius: "50%", display: "inline-block", flexShrink: 0 },

  layout: { flex: 1, minHeight: 0, display: "flex", gap: 18, alignItems: "stretch" },
  calendar: { flex: "5 1 760px", minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", background: "#fff", borderRadius: 16, padding: 16, boxShadow: T.shadowMd },
  calBar: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexShrink: 0 },
  month: { margin: 0, fontSize: 20, fontWeight: 800 },
  tlWrap: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" },
  weekScroll: { flex: 1, minHeight: 0, overflow: "auto", border: `1px solid ${T.line}`, borderRadius: 12 },
  weekGrid: { display: "grid", gridTemplateColumns: "68px repeat(7, minmax(140px, 1fr))", gridAutoRows: "minmax(44px, auto)", minWidth: 1050, position: "relative" },
  weekCorner: { position: "sticky", top: 0, left: 0, zIndex: 4, display: "flex", alignItems: "center", justifyContent: "center", background: "#F4F7F6", color: T.muted, fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".06em", borderBottom: `1px solid ${T.lineStrong}` },
  weekDayHead: { position: "sticky", top: 0, zIndex: 3, display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, padding: "9px 4px", background: "rgba(244,247,246,.96)", backdropFilter: "blur(6px)", color: INK, border: 0, borderBottom: `1px solid ${T.lineStrong}`, borderLeft: `1px solid ${T.line}`, cursor: "pointer", fontFamily: "inherit", fontSize: 11.5, whiteSpace: "nowrap", borderRadius: 0 },
  weekDaySelected: { background: "#E8F5F4", boxShadow: `inset 0 -3px ${TEAL}` },
  weekToday: { background: "#EEF8F7", color: TEAL },
  weekTime: { position: "sticky", left: 0, zIndex: 2, display: "flex", alignItems: "flex-start", justifyContent: "center", paddingTop: 8, background: "#F8FAF9", color: T.muted, fontSize: 11.5, fontWeight: 500, fontVariantNumeric: "tabular-nums", borderRight: `1px solid ${T.line}` },
  weekCell: { minWidth: 0, display: "flex", flexDirection: "column", gap: 4, padding: 4, borderLeft: `1px solid ${T.line}`, background: "#fff" },
  weekCellOutsideHours: { background: "#F5F8FD" },
  weekCellToday: { background: "#F7FCFB" },
  weekTimeOutsideHours: { background: "#F0F4FA" },
  weekBreak: { gridColumn: "span 7", display: "flex", alignItems: "center", justifyContent: "center", color: T.muted, fontSize: 13, fontWeight: 500, background: "repeating-linear-gradient(45deg,#F4F7F6,#F4F7F6 8px,#EBF1EF 8px,#EBF1EF 16px)", borderBottom: `1px solid ${T.line}` },
  weekAppointment: { ...btn, display: "flex", flexDirection: "column", alignItems: "stretch", justifyContent: "center", gap: 3, width: "100%", minHeight: 40, padding: "5px 8px", textAlign: "left", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", borderLeft: "4px solid", borderRadius: 7, fontSize: 11, fontWeight: 500 },
  weekAppointmentTop: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4, minWidth: 0 },
  locationTag: { display: "inline-block", flexShrink: 0, padding: "1px 7px", borderRadius: 99, background: "#D3EFDF", color: "#0E5A36", fontSize: 9.5, fontWeight: 700 },
  otherLocationTag: { background: "#DCE9FB", color: "#1457A6" },
  weekActions: { display: "flex", flexWrap: "wrap", gap: 4, alignItems: "stretch" },
  weekFreeCount: { marginLeft: 4, color: T.green, fontSize: 10, fontWeight: 700 },
  weekFree: { ...btn, flex: "1 1 auto", minHeight: 26, padding: "3px 8px", background: "#F1F8F5", color: T.tealDark, border: "1px solid #CFE6DD", fontSize: 11.5, fontWeight: 600, textAlign: "left", whiteSpace: "nowrap" },
  weekBlocked: { padding: "5px 8px", borderRadius: 7, background: "#EEF1F0", color: "#4F625F", fontSize: 10.5, fontWeight: 700, textAlign: "center" },
  weekBlock: { ...btn, minHeight: 24, padding: "3px 8px", background: "#FFF4E5", color: "#87500A", border: "1px solid #EAC98F", fontSize: 11, fontWeight: 700 },
  weekUnblock: { ...btn, minHeight: 24, padding: "3px 8px", background: "#DDF3E7", color: "#0E6B3D", border: "1px solid #A9DDBB", fontSize: 11, fontWeight: 700 },
  weekUrgent: { ...btn, minHeight: 26, padding: "3px 8px", background: "#FFF1E0", color: "#9A4A00", border: "1px solid #F1C48F", fontSize: 11.5, fontWeight: 700, textAlign: "left", whiteSpace: "nowrap" },
  weekOther: { ...btn, minHeight: 26, padding: "3px 8px", background: "#EEF4FD", color: "#1457A6", border: "1px solid #C9DCF3", fontSize: 11.5, fontWeight: 600, textAlign: "left", whiteSpace: "nowrap" },

  side: { flex: "0 0 clamp(320px, 27vw, 420px)", minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", background: "#fff", borderRadius: 16, padding: 14, boxShadow: T.shadowMd, overflow: "hidden", transition: "flex-basis .25s ease" },
  sideCollapsed: { flex: "0 0 56px", minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", background: "#fff", borderRadius: 16, padding: 0, boxShadow: T.shadowMd, overflow: "hidden", transition: "flex-basis .25s ease" },
  sideHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8, flexShrink: 0 },
  sideHeadTitle: { fontSize: 15, fontWeight: 800, letterSpacing: "-0.02em" },
  collapseBtn: { ...btn, width: 34, height: 34, padding: 0, background: "#F0F4F3", color: T.inkSoft, border: `1px solid ${T.line}`, borderRadius: 10, fontSize: 18, lineHeight: 1 },
  sideRail: { ...btn, flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 14, padding: "14px 0", width: "100%", background: "transparent", borderRadius: 16, color: T.inkSoft },
  collapseBtnInner: { display: "grid", placeItems: "center", width: 34, height: 34, borderRadius: 10, background: "#F0F4F3", border: `1px solid ${T.line}`, fontSize: 18, lineHeight: 1 },
  railBadge: { display: "grid", placeItems: "center", minWidth: 28, height: 28, padding: "0 6px", borderRadius: 99, background: "#FEF3D7", color: "#7A4B00", fontSize: 13, fontWeight: 800 },
  railLabel: { writingMode: "vertical-rl", transform: "rotate(180deg)", fontSize: 12.5, fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase", color: T.muted },
  sideTitle: { margin: "0 0 8px", fontSize: 17, flexShrink: 0 },
  sideTabs: { display: "flex", gap: 4, marginBottom: 10, borderBottom: `1px solid ${T.line}`, flexShrink: 0 },
  sideTab: { ...btn, flex: 1, minWidth: 0, padding: "10px 4px", borderRadius: "9px 9px 0 0", background: "transparent", fontWeight: 600, fontSize: 12.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  sideTabActive: { background: "#F2F7F6", boxShadow: `inset 0 -3px ${TEAL}` },
  sideList: { minHeight: 0, flex: 1, overflowY: "auto" },
  empty: { color: T.muted, fontSize: 13.5, padding: "10px 4px" },
  row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, width: "100%", padding: "10px 8px", borderBottom: `1px solid ${T.line}`, color: INK, borderRadius: 8, transition: "background-color .15s ease" },
  rowMain: { ...btn, display: "flex", alignItems: "center", gap: 12, flex: "0 0 auto", minWidth: 64, padding: 0, background: "none", borderRadius: 0, color: INK, textAlign: "left" },
  rowInfo: { ...btn, flex: "1 1 130px", minWidth: 130, padding: 0, background: "none", borderRadius: 0, color: INK, textAlign: "left", fontWeight: 500 },
  returnCheck: { display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0, color: "#0E6B3D", fontSize: 12.5, fontWeight: 600, cursor: "pointer" },
  returnCheckbox: { display: "inline-flex", alignItems: "center", gap: 8, width: "fit-content", padding: "11px 16px", borderRadius: 10, background: "#E4F0FF", color: "#1457A6", fontSize: 14, fontWeight: 600, cursor: "pointer", border: "1px solid #BBD6F5" },
  rowTime: { fontWeight: 800, fontSize: 15, width: 46, textAlign: "left", fontVariantNumeric: "tabular-nums" },
  badge: { display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", borderRadius: 99, fontSize: 11.5, fontWeight: 600, width: "fit-content", whiteSpace: "nowrap" },
  badgeButton: { border: 0, cursor: "pointer", fontFamily: "inherit", whiteSpace: "normal", textAlign: "left", maxWidth: "100%" },

  table: { width: "100%", borderCollapse: "separate", borderSpacing: 0, fontSize: 13.5 },
  th: { textAlign: "left", padding: "12px 14px", background: INK, color: "#fff", fontWeight: 600, fontSize: 12, textTransform: "uppercase", letterSpacing: ".05em", whiteSpace: "nowrap" },
  td: { padding: "12px 14px", borderBottom: `1px solid ${T.line}` },

  overlay: { position: "fixed", inset: 0, background: "rgba(10,30,36,.5)", backdropFilter: "blur(3px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 10, animation: "rdv-fade .2s ease" },
  modal: { background: "#fff", borderRadius: 18, padding: 26, width: "100%", maxWidth: 460, maxHeight: "90vh", overflowY: "auto" },
  modalHead: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 },
  detailActions: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 },
  rhActions: { display: "flex", flex: "1 1 100%", flexWrap: "wrap", alignItems: "center", gap: 12 },
  outcomeForm: { display: "grid", gap: 14, marginTop: 20, paddingTop: 18, borderTop: `1px solid ${T.line}` },
  outcomeTitle: { margin: 0, color: INK, fontSize: 16 },
  label: { display: "grid", gap: 6, fontSize: 13, fontWeight: 600, color: T.inkSoft },
  input: { padding: "11px 12px", borderRadius: 10, border: `1px solid ${T.lineStrong}`, fontSize: 14, fontFamily: "inherit", fontWeight: 400, color: INK, width: "100%", boxSizing: "border-box", background: "#fff" },
  urgentBox: { display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, padding: "11px 14px", borderRadius: 10, border: "1px solid", cursor: "pointer" },
  urgentTag: { fontSize: 9.5, fontWeight: 800, background: T.red, color: "#fff", borderRadius: 99, padding: "2px 7px", flexShrink: 0, letterSpacing: ".03em" },

  /* Vue collaborateur */
  collaboratorPage: { minHeight: "100vh", boxSizing: "border-box", padding: "26px clamp(14px, 3vw, 40px)", background: T.bg, color: INK, fontFamily: T.font, fontSize: 14 },
  collaboratorHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 20 },
  collaboratorPanel: { padding: 22, background: "#fff", borderRadius: 18, boxShadow: T.shadowMd },
  presenceCount: { display: "flex", alignItems: "center", gap: 8, width: "fit-content", marginBottom: 14, padding: "8px 12px", borderRadius: 10, background: "#E4F0FF", color: "#1457A6", fontSize: 14, fontWeight: 700 },
  presenceDot: { width: 9, height: 9, borderRadius: "50%", background: T.green },
};

/* Thème Claymorphism : fusionné par-dessus les styles de base */
Object.entries(CLAY_S).forEach(([key, style]) => { S[key] = { ...S[key], ...style }; });