import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CANTINE_STYLES from "./cantine.css?inline";
import ConfirmDialog from "../../shared/ConfirmDialog.jsx";
import Icon from "../../shared/Icon.jsx";
import useNotificationSound from "../../shared/useNotificationSound.jsx";
import RhInformationAccess from "../information_rh/RhInformationAccess.jsx";
import {
  getCachedCantineData,
  invalidateCantineDataCache,
  loadCantineData,
} from "./cantineData.js";

const API = window.location.origin;
const DAY_LABELS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const EMPTY_ADDITION = {
  collaborator: "",
  matricule: "",
  nom_prenom: "",
  commentaire: "",
};

/* ------------------------------------------------------------------ */
/*  Utilitaires                                                        */
/* ------------------------------------------------------------------ */
function mondayOf(date) {
  const monday = new Date(date);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function displayDate(value) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

function initials(name, fallback = "?") {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  return (parts[0][0] + (parts[1]?.[0] || "")).toUpperCase();
}

function todayInMadagascar() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Indian/Antananarivo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function errorText(data, fallback) {
  return typeof data?.detail === "string" && data.detail !== "Internal Server Error"
    ? data.detail
    : fallback;
}

const NON_MEAL_CHOICES = new Set(["ABSENT", "PAS DE COMMANDE", "AUCUN CHOIX", "AUCUN REPAS"]);

function hasTimePlanning(value) {
  return /^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(String(value || "").trim());
}

function hasMealChoice(value) {
  const choice = String(value || "").trim().toLocaleUpperCase();
  return Boolean(choice) && !NON_MEAL_CHOICES.has(choice);
}

function weekdayName(dateValue) {
  const date = new Date(`${dateValue}T00:00:00`);
  return DAY_LABELS[(date.getDay() + 6) % 7];
}

async function copyCantineText(text) {
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(text); return; } catch { /* fallback for HTTP or denied permissions */ }
  }
  const field = document.createElement("textarea");
  field.value = text;
  field.style.cssText = "position:fixed;left:0;top:0;opacity:0;pointer-events:none";
  const previous = document.activeElement;
  document.body.appendChild(field);
  try {
    field.focus();
    field.select();
    if (!document.execCommand("copy")) throw new Error("Copie indisponible");
  } finally {
    field.remove();
    previous?.focus();
  }
}

function formatMailActionCopyMessage(actions) {
  const firstAction = actions[0];
  if (firstAction.action_type === "attribution") {
    return `Pour attribution : ${firstAction.source_matricule || "origine inconnue"} à ${firstAction.matricule}`;
  }
  const weekdays = [...new Set(actions.map((action) => action.date))]
    .sort()
    .map(weekdayName)
    .join(", ")
    .toLocaleLowerCase("fr-FR");
  return `Pour rajout ${weekdays} : ${firstAction.matricule}`;
}

function chartAxisMaximum(value) {
  const tickCount = 4;
  if (value <= 0) return tickCount;
  const roughStep = value / tickCount;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const normalizedStep = roughStep / magnitude;
  const step = normalizedStep <= 1 ? 1 : normalizedStep <= 2 ? 2 : normalizedStep <= 5 ? 5 : 10;
  return Math.max(tickCount, step * magnitude * tickCount);
}

function CantineDailyChart({ days }) {
  const width = 920;
  const height = 340;
  const tickCount = 4;
  const margin = { top: 24, right: 68, bottom: 58, left: 68 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const plotBottom = margin.top + plotHeight;
  const mealsMaximum = chartAxisMaximum(Math.max(0, ...days.map(({ mealCount }) => mealCount)));
  const additionsMaximum = chartAxisMaximum(Math.max(0, ...days.map(({ additionCount }) => additionCount)));
  const slotWidth = plotWidth / Math.max(days.length, 1);
  const barWidth = Math.min(24, slotWidth * 0.26);
  const barGap = Math.min(8, slotWidth * 0.08);

  return (
    <section className="cantine-rh-chart-panel" aria-label="Histogramme des repas et rajouts par date">
      <div className="cantine-rh-chart-legend" aria-hidden="true">
        <span className="cantine-rh-chart-legend-item">
          <span className="cantine-rh-chart-swatch" style={{ background: "#0F766E" }} />
          Repas · axe Y gauche
        </span>
        <span className="cantine-rh-chart-legend-item">
          <span className="cantine-rh-chart-swatch" style={{ background: "#8B5CF6" }} />
          Rajouts · axe Y droit
        </span>
      </div>
      <div className="cantine-rh-chart-scroll">
        <svg
          className="cantine-rh-chart-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Histogramme journalier : les repas sont lus sur l’axe vertical gauche et les rajouts sur l’axe vertical droit."
        >
          {Array.from({ length: tickCount + 1 }, (_, index) => {
            const fraction = index / tickCount;
            const y = margin.top + plotHeight * fraction;
            const mealsTick = Math.round(mealsMaximum * (1 - fraction));
            const additionsTick = Math.round(additionsMaximum * (1 - fraction));
            return (
              <g key={`grid-${index}`}>
                <line x1={margin.left} x2={width - margin.right} y1={y} y2={y} stroke="#E3ECE9" />
                <text x={margin.left - 10} y={y + 4} textAnchor="end" fill="#647975" fontSize="11">{mealsTick}</text>
                <text x={width - margin.right + 10} y={y + 4} textAnchor="start" fill="#647975" fontSize="11">{additionsTick}</text>
              </g>
            );
          })}
          <line x1={margin.left} x2={margin.left} y1={margin.top} y2={plotBottom} stroke="#9AA9A5" />
          <line x1={width - margin.right} x2={width - margin.right} y1={margin.top} y2={plotBottom} stroke="#9AA9A5" />
          <line x1={margin.left} x2={width - margin.right} y1={plotBottom} y2={plotBottom} stroke="#9AA9A5" />
          <text x="16" y={margin.top + plotHeight / 2} transform={`rotate(-90 16 ${margin.top + plotHeight / 2})`} textAnchor="middle" fill="#17383D" fontSize="11">
            Nombre de repas
          </text>
          <text x={width - 16} y={margin.top + plotHeight / 2} transform={`rotate(90 ${width - 16} ${margin.top + plotHeight / 2})`} textAnchor="middle" fill="#17383D" fontSize="11">
            Nombre de rajouts
          </text>
          {days.map((day, index) => {
            const centerX = margin.left + slotWidth * (index + 0.5);
            const mealsHeight = (day.mealCount / mealsMaximum) * plotHeight;
            const additionsHeight = (day.additionCount / additionsMaximum) * plotHeight;
            const dateLabel = new Date(`${day.date}T00:00:00`).toLocaleDateString("fr-FR", {
              day: "2-digit",
              month: "2-digit",
            });
            const fullDate = displayDate(day.date);
            return (
              <g key={day.date}>
                <rect
                  x={centerX - barWidth - barGap / 2}
                  y={plotBottom - mealsHeight}
                  width={barWidth}
                  height={mealsHeight}
                  rx="3"
                  fill="#0F766E"
                >
                  <title>{`${fullDate} · Repas : ${day.mealCount}`}</title>
                </rect>
                <rect
                  x={centerX + barGap / 2}
                  y={plotBottom - additionsHeight}
                  width={barWidth}
                  height={additionsHeight}
                  rx="3"
                  fill="#8B5CF6"
                >
                  <title>{`${fullDate} · Rajouts : ${day.additionCount}`}</title>
                </rect>
                <text x={centerX} y={plotBottom + 20} textAnchor="middle" fill="#647975" fontSize="11">{dateLabel}</text>
              </g>
            );
          })}
          <text x={width / 2} y={height - 7} textAnchor="middle" fill="#17383D" fontSize="11">Date</text>
        </svg>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Composant                                                          */
/* ------------------------------------------------------------------ */
export default function CantinePage({ token, role, onLogout }) {
  const [weekStart, setWeekStart] = useState(() => {
    const today = todayInMadagascar();
    return dateKey(mondayOf(new Date(`${today}T00:00:00`)));
  });
  const initialData = getCachedCantineData(token, role, weekStart);
  const [entries, setEntries] = useState(initialData?.entries || []);
  const [mailActions, setMailActions] = useState(initialData?.mailActions || []);
  const [availableMeals, setAvailableMeals] = useState(initialData?.meals || []);
  const [mealsLoaded, setMealsLoaded] = useState(Boolean(initialData));
  const [mealsLoadFailed, setMealsLoadFailed] = useState(Boolean(initialData && !initialData.mealsValid));
  const [collaborators, setCollaborators] = useState(initialData?.collaborators || []);
  const collaboratorsLoadedRef = useRef(Array.isArray(initialData?.collaborators));
  const knownPendingAdditionsRef = useRef(null);
  const [matriculeSearch, setMatriculeSearch] = useState("");
  const [search, setSearch] = useState("");
  const [addition, setAddition] = useState(EMPTY_ADDITION);
  const [additionCollaboratorSearch, setAdditionCollaboratorSearch] = useState("");
  const [additionSearchMessage, setAdditionSearchMessage] = useState("");
  const [additionDates, setAdditionDates] = useState([]);
  const [additionFormOpen, setAdditionFormOpen] = useState(false);
  const [rhDashboardTab, setRhDashboardTab] = useState("approvals");
  const [rhDashboardOpen, setRhDashboardOpen] = useState(false);
  const [assignment, setAssignment] = useState(null);
  const [mealChoice, setMealChoice] = useState(null);
  const [assignmentComment, setAssignmentComment] = useState("");
  const [assignmentSearch, setAssignmentSearch] = useState("");
  const [assignmentForm, setAssignmentForm] = useState({ matricule: "", nom_prenom: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmation, setConfirmation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [validating, setValidating] = useState(() => new Set());
  const [copying, setCopying] = useState(() => new Set());
  const copyingRef = useRef(new Set());
  const validationLock = useRef(new Set());
  const validationRevision = useRef(0);
  const [choiceLink, setChoiceLink] = useState("");
  const [choiceLinkDraft, setChoiceLinkDraft] = useState("");
  const [choiceLinkLoading, setChoiceLinkLoading] = useState(true);
  const [choiceLinkError, setChoiceLinkError] = useState("");
  const [choiceLinkSaving, setChoiceLinkSaving] = useState(false);
  const canManage = role === "production" || role === "rh" || role === "support";
  useNotificationSound(error || notice);
  const syncEntries = useCallback((nextEntries) => {
    const pending = nextEntries.filter((entry) => entry.rajout && entry.validation === false);
    const getPendingId = (entry) => `${String(entry.matricule || "").trim().toUpperCase()}:${entry.date}`;
    const nextPendingIds = new Set(pending.map(getPendingId));
    const previousPendingIds = knownPendingAdditionsRef.current;
    if (role === "rh" && previousPendingIds) {
      const newRequests = pending.filter((entry) => !previousPendingIds.has(getPendingId(entry)));
      if (newRequests.length === 1) {
        setNotice(`Nouveau rajout à valider : ${newRequests[0].matricule}, ${displayDate(newRequests[0].date)}.`);
      } else if (newRequests.length > 1) {
        setNotice(`${newRequests.length} nouveaux rajouts à valider.`);
      }
    }
    knownPendingAdditionsRef.current = nextPendingIds;
    setEntries(nextEntries);
  }, [role]);

  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, index) => {
    const date = new Date(`${weekStart}T00:00:00`);
    date.setDate(date.getDate() + index);
    return date;
  }), [weekStart]);
  const todayKey = todayInMadagascar();
  const selectableWeekDays = weekDays.filter((day) => dateKey(day) >= todayKey);
  const isCurrentWeek = weekStart === dateKey(mondayOf(new Date(`${todayKey}T00:00:00`)));

  const load = useCallback(async (includeCollaborators = false, forceRefresh = false) => {
    try {
      return await loadCantineData(token, role, weekStart, includeCollaborators, forceRefresh);
    } catch (loadError) {
      if (loadError.status === 401) onLogout();
      throw loadError;
    }
  }, [onLogout, role, token, weekStart]);

  useEffect(() => {
    let active = true;
    let refreshing = false;
    const refresh = async (includeCollaborators = false) => {
      if (refreshing || (!includeCollaborators && document.hidden)) return;
      if (validationLock.current.size || copyingRef.current.size) return;
      refreshing = true;
      const revision = validationRevision.current;
      try {
        const data = await load(includeCollaborators, true);
        if (active && revision === validationRevision.current && validationLock.current.size === 0 && copyingRef.current.size === 0) {
          if (data.entries) syncEntries(data.entries);
          if (data.meals) setAvailableMeals(data.meals);
          setMealsLoaded(true);
          setMealsLoadFailed(!data.mealsValid);
          if (data.collaborators) {
            setCollaborators(data.collaborators);
            collaboratorsLoadedRef.current = true;
          }
          if (data.mailActions) setMailActions(data.mailActions);
          setError(data.error);
        }
      } catch (loadError) {
        if (active) {
          setMealsLoaded(true);
          setMealsLoadFailed(true);
          setError(loadError.message);
        }
      } finally {
        refreshing = false;
      }
    };
    void refresh(canManage && !collaboratorsLoadedRef.current);
    const onVisibilityChange = () => {
      if (!document.hidden) void refresh(canManage && !collaboratorsLoadedRef.current);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh(canManage && !collaboratorsLoadedRef.current);
    }, 10_000);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [canManage, load, syncEntries]);

  useEffect(() => {
    let active = true;
    const refreshChoiceLink = async () => {
      try {
        const response = await fetch(`${API}/cantine/lien-choix`);
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(errorText(data, `Impossible de charger le lien Cantine (HTTP ${response.status}).`));
        }
        if (!data || !(data.link === null || typeof data.link === "string")) {
          throw new Error("Réponse inattendue pour le lien de choix de la cantine.");
        }
        if (active) {
          const link = data.link || "";
          setChoiceLink(link);
          setChoiceLinkDraft((current) => current === choiceLink ? link : current);
          setChoiceLinkError("");
        }
      } catch (loadError) {
        if (active) setChoiceLinkError(loadError.message);
      } finally {
        if (active) setChoiceLinkLoading(false);
      }
    };
    void refreshChoiceLink();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refreshChoiceLink();
    }, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [choiceLink]);

  const request = async (url, method, body) => {
    const response = await fetch(`${API}${url}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => null);
    if (response.status === 401) {
      onLogout();
      throw new Error("Votre session a expiré. Veuillez vous reconnecter.");
    }
    if (!response.ok) {
      throw new Error(errorText(data, `Action refusée (HTTP ${response.status}).`));
    }
    return data;
  };

  const saveChoiceLink = async (event) => {
    event.preventDefault();
    setChoiceLinkSaving(true);
    setChoiceLinkError("");
    try {
      const data = await request("/cantine/rh/lien-choix", "PUT", {
        link: choiceLinkDraft.trim() || null,
      });
      if (!data || !(data.link === null || typeof data.link === "string")) {
        throw new Error("Réponse inattendue après l’enregistrement du lien Cantine.");
      }
      setChoiceLink(data.link || "");
      setChoiceLinkDraft(data.link || "");
      setNotice("Le lien de choix de la cantine a été enregistré.");
    } catch (saveError) {
      setChoiceLinkError(saveError.message);
    } finally {
      setChoiceLinkSaving(false);
    }
  };

  const perform = async (action, successMessage, refreshCollaborators = false) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      invalidateCantineDataCache();
      const data = await load(canManage && refreshCollaborators, true);
      if (data.entries) syncEntries(data.entries);
      if (data.meals) setAvailableMeals(data.meals);
      setMealsLoaded(true);
      setMealsLoadFailed(!data.mealsValid);
      if (data.collaborators) {
        setCollaborators(data.collaborators);
        collaboratorsLoadedRef.current = true;
      }
      if (data.mailActions) setMailActions(data.mailActions);
      setNotice(successMessage);
      setError(data.error);
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusy(false);
    }
  };

  const changeWeek = (nextWeek) => {
    if (validationLock.current.size || copyingRef.current.size) return;
    setWeekStart(nextWeek);
    setEntries([]);
    setMailActions([]);
    knownPendingAdditionsRef.current = null;
    setAvailableMeals([]);
    setMealsLoaded(false);
    setMealsLoadFailed(false);
    setError("");
  };

  const shiftWeek = (delta) => {
    const next = new Date(`${weekStart}T00:00:00`);
    next.setDate(next.getDate() + delta * 7);
    changeWeek(dateKey(next));
    setAdditionDates([]);
  };

  const goToCurrentWeek = () => {
    changeWeek(dateKey(mondayOf(new Date(`${todayKey}T00:00:00`))));
    setAdditionDates([]);
  };

  const ownMatricule = role === "collaborateur"
    ? String(entries.find((entry) => entry.is_self)?.matricule || "").trim().toUpperCase()
    : "";
  const selectedMatricule = search || ownMatricule;
  const searchEmployee = (event) => {
    event.preventDefault();
    const matricule = (matriculeSearch || ownMatricule).trim().toUpperCase();
    setSearch(matricule);
  };
  const selectedEmployeeEntries = useMemo(
    () => entries.filter(
      (entry) => !selectedMatricule || String(entry.matricule || "").trim().toUpperCase() === selectedMatricule,
    ),
    [entries, selectedMatricule],
  );
  const selectedEmployeeName = selectedEmployeeEntries[0]?.nom_prenom;
  const pendingEntriesThisWeek = useMemo(
    () => entries.filter((entry) => entry.rajout && entry.validation === false),
    [entries],
  );
  const approvedAdditionsThisWeek = useMemo(
    () => entries.filter((entry) => entry.rajout && entry.validation === true),
    [entries],
  );
  const totalAdditionsThisWeek = pendingEntriesThisWeek.length + approvedAdditionsThisWeek.length;
  const pendingByMatricule = useMemo(() => {
    const pending = new Map();
    for (const entry of pendingEntriesThisWeek) {
      const personEntries = pending.get(entry.matricule) || [];
      personEntries.push(entry);
      pending.set(entry.matricule, personEntries);
    }
    return pending;
  }, [pendingEntriesThisWeek]);
  const pendingGroups = useMemo(
    () => Array.from(pendingByMatricule.entries()),
    [pendingByMatricule],
  );
  const mailActionGroups = useMemo(() => {
    const groups = new Map();
    for (const action of mailActions) {
      if (action.copied_at) continue;
      const key = action.action_type === "rajout"
        ? `rajout:${String(action.matricule).trim().toUpperCase()}`
        : `attribution:${action.id}`;
      const group = groups.get(key) || [];
      group.push(action);
      groups.set(key, group);
    }
    return Array.from(groups, ([id, actions]) => ({ id, actions }));
  }, [mailActions]);
  const dailySummaryByDay = useMemo(() => {
    const byDate = new Map(weekDays.map((day) => [dateKey(day), {
      mealCount: 0,
      additions: [],
    }]));
    for (const entry of entries) {
      const dailySummary = byDate.get(entry.date);
      if (!dailySummary) continue;
      if (entry.rajout) dailySummary.additions.push(entry.matricule);
      if (
        hasMealChoice(entry.attribution) || hasMealChoice(entry.choix)
      ) {
        if (!entry.rajout || entry.validation === true) dailySummary.mealCount += 1;
      }
    }
    return weekDays.map((day) => {
      const summary = byDate.get(dateKey(day));
      const matricules = summary.additions.sort((first, second) => first.localeCompare(second));
      return {
        date: dateKey(day),
        mealCount: summary.mealCount,
        additionCount: matricules.length,
        matricules,
      };
    });
  }, [entries, weekDays]);

  /* Suggestions en direct pendant la saisie du collaborateur */
  const additionSuggestions = useMemo(() => {
    const query = additionCollaboratorSearch.trim().toLocaleLowerCase();
    if (!query || addition.matricule || addition.collaborator === "__new__") return [];
    return collaborators
      .filter((person) => `${person.matricule} - ${person.nom_prenom || ""}`.toLocaleLowerCase().includes(query))
      .slice(0, 6);
  }, [additionCollaboratorSearch, addition.matricule, addition.collaborator, collaborators]);

  const assignmentSuggestions = useMemo(() => {
    const query = assignmentSearch.trim().toLocaleLowerCase();
    if (!query || assignmentForm.matricule) return [];
    return collaborators
      .filter((person) => {
        const matricule = String(person.matricule || "").trim().toUpperCase();
        if (assignment?.source_matricule && matricule === String(assignment.source_matricule).trim().toUpperCase()) return false;
        const existingEntry = entries.find((entry) => (
          String(entry.matricule || "").trim().toUpperCase() === matricule
          && entry.date === assignment?.date
        ));
        const alreadyHasMeal = Boolean(
          hasMealChoice(existingEntry?.attribution)
          || hasMealChoice(existingEntry?.choix)
        );
        const pendingAddition = Boolean(existingEntry?.rajout && existingEntry.validation === false);
        return !alreadyHasMeal
          && !pendingAddition
          && `${person.matricule} - ${person.nom_prenom || ""}`.toLocaleLowerCase().includes(query);
      })
      .slice(0, 6);
  }, [assignmentSearch, assignmentForm.matricule, collaborators, entries, assignment]);

  const assignmentRecipientBlocked = useMemo(() => {
    if (!assignment || !assignmentForm.matricule) return "";
    const matricule = assignmentForm.matricule.trim().toUpperCase();
    if (matricule === String(assignment.source_matricule || "").trim().toUpperCase()) {
      return "Le repas ne peut pas être attribué au collaborateur qui l’a libéré.";
    }
    const existingEntry = entries.find((entry) => (
      String(entry.matricule || "").trim().toUpperCase() === matricule
      && entry.date === assignment.date
    ));
    if (hasMealChoice(existingEntry?.attribution) || hasMealChoice(existingEntry?.choix)) {
      return "Ce collaborateur a déjà une commande à cette date.";
    }
    if (existingEntry?.rajout && existingEntry.validation === false) {
      return "Un rajout attend déjà la validation RH pour ce collaborateur.";
    }
    return "";
  }, [assignment, assignmentForm.matricule, entries]);

  const selectCollaborator = (value) => {
    setAdditionDates([]);
    if (value === "__new__") {
      setAdditionCollaboratorSearch("");
      setAdditionSearchMessage("");
      setAddition({ ...EMPTY_ADDITION, collaborator: "__new__" });
      return;
    }
    const selected = value;
    if (!selected) return;
    setAddition({
      ...EMPTY_ADDITION,
      collaborator: selected.matricule,
      matricule: selected.matricule,
      nom_prenom: selected.nom_prenom || "",
    });
    setAdditionCollaboratorSearch(`${selected.matricule} - ${selected.nom_prenom || "Nom non renseigné"}`);
    setAdditionSearchMessage("");
  };

  const openAdditionForm = () => {
    setAddition(EMPTY_ADDITION);
    setAdditionCollaboratorSearch("");
    setAdditionSearchMessage("");
    setAdditionDates([]);
    setAdditionFormOpen(true);
  };

  const openNewCollaboratorForm = () => {
    selectCollaborator("__new__");
    setAdditionFormOpen(true);
  };

  const closeAdditionForm = () => {
    setAddition(EMPTY_ADDITION);
    setAdditionCollaboratorSearch("");
    setAdditionSearchMessage("");
    setAdditionDates([]);
    setAdditionFormOpen(false);
  };

  const searchAdditionCollaborator = () => {
    const query = additionCollaboratorSearch.trim().toLocaleLowerCase();
    if (!query) {
      setAdditionSearchMessage("Saisissez un matricule ou un nom pour lancer la recherche.");
      return;
    }
    const matches = collaborators.filter((person) => `${person.matricule} - ${person.nom_prenom || ""}`
      .toLocaleLowerCase()
      .includes(query));
    if (matches.length === 1) {
      selectCollaborator(matches[0]);
    } else if (matches.length === 0) {
      setAdditionSearchMessage("Aucun collaborateur trouvé. Vous pouvez créer un nouveau collaborateur.");
    } else {
      setAdditionSearchMessage("Plusieurs résultats correspondent. Choisissez dans la liste ou précisez le matricule.");
    }
  };

  const toggleAdditionDate = (date) => {
    setAdditionDates((current) => current.includes(date)
      ? current.filter((item) => item !== date)
      : [...current, date].sort());
  };

  const addCantineEntries = (event) => {
    event.preventDefault();
    const duplicateDate = additionDates.find((date) => entries.some((entry) => (
      String(entry.matricule || "").trim().toUpperCase() === addition.matricule.trim().toUpperCase()
      && entry.date === date
      && (entry.rajout || hasMealChoice(entry.attribution) || (hasTimePlanning(entry.planning) && hasMealChoice(entry.choix)))
    )));
    if (duplicateDate) {
      setError(`Un repas ou un rajout existe déjà pour ce collaborateur le ${displayDate(duplicateDate)}.`);
      return;
    }
    void perform(async () => {
      await request("/cantine/rajouts", "POST", {
        matricule: addition.matricule,
        nom_prenom: addition.nom_prenom,
        dates: additionDates,
        commentaire: addition.commentaire,
      });
      setAddition(EMPTY_ADDITION);
      setAdditionCollaboratorSearch("");
      setAdditionSearchMessage("");
      setAdditionDates([]);
      setAdditionFormOpen(false);
    }, role === "rh"
      ? "Les repas sélectionnés ont été ajoutés et validés."
      : "Les repas sélectionnés ont été envoyés au RH pour validation.", true);
  };

  const validatePendingGroup = (matricule, validation) => {
    const pending = pendingByMatricule.get(matricule) || [];
    const dates = pending
      .map((entry) => entry.date);
    const validate = async () => {
      if (!dates.length || validationLock.current.has(matricule)) return;
      if (!validation) {
        await perform(() => request(`/cantine/${encodeURIComponent(matricule)}/validation-multiple`, "PUT", { dates, validation }), `${dates.length} rajout(s) refusé(s).`);
        return;
      }
      validationLock.current.add(matricule);
      validationRevision.current += 1;
      setValidating(new Set(validationLock.current));
      setError("");
      try {
        await request(`/cantine/${encodeURIComponent(matricule)}/validation-multiple`, "PUT", { dates, validation: true });
        invalidateCantineDataCache();
        setEntries(current => current.map(entry => entry.matricule === matricule && dates.includes(entry.date) ? { ...entry, validation: true, attribution: entry.choix, copied_at: null } : entry));
        setNotice(`${dates.length} rajout(s) validé(s).`);
        try {
          const actions = await request(`/cantine/rh/actions-mail?week_start=${encodeURIComponent(weekStart)}`, "GET");
          if (Array.isArray(actions)) setMailActions(current => {
            const merged = new Map(current.map(action => [action.id, action]));
            for (const action of actions) if (!merged.has(action.id)) merged.set(action.id, action);
            return [...merged.values()];
          });
        } catch {
          setError("Rajout validé. La liste à copier sera synchronisée automatiquement.");
        }
      } catch (error) {
        setError(error.message);
      } finally {
        validationLock.current.delete(matricule);
        setValidating(new Set(validationLock.current));
      }
    };
    if (!validation) {
      setConfirmation({
        title: "Refuser les rajouts ?",
        message: `Confirmer le refus de ${dates.length} rajout(s) pour ${matricule} ?`,
        confirmLabel: "Refuser les rajouts",
        cancelLabel: "Garder les demandes",
        onConfirm: () => void validate(),
      });
      return;
    }
    void validate();
  };

  const copyMailAction = async (group) => {
    if (busy || copyingRef.current.has(group.id)) return;
    copyingRef.current.add(group.id);
    setCopying(new Set(copyingRef.current));
    validationRevision.current += 1;
    setError("");
    const ids = new Set(group.actions.map(action => action.id));
    let clipboardCopied = false;
    try {
      await copyCantineText(formatMailActionCopyMessage(group.actions));
      clipboardCopied = true;
      setMailActions(current => current.filter(action => !ids.has(action.id)));
      setNotice("Texte copié. Enregistrement en cours…");
      await request("/cantine/rh/actions-mail/copier", "PUT", {
        action_ids: [...ids],
      });
      invalidateCantineDataCache();
      setNotice("Copié avec succès.");
    } catch (error) {
      if (clipboardCopied) {
        setMailActions(current => {
          const merged = new Map(current.map(action => [action.id, action]));
          for (const action of group.actions) if (!merged.has(action.id)) merged.set(action.id, action);
          return [...merged.values()];
        });
      }
      setNotice("");
      setError("La copie ou son enregistrement a échoué. Réessayez. " + error.message);
    } finally {
      validationRevision.current += 1;
      copyingRef.current.delete(group.id);
      setCopying(new Set(copyingRef.current));
    }
  };

  const cancel = (entry) => {
    const meal = hasMealChoice(entry.attribution) ? entry.attribution : entry.choix;
    setConfirmation({
      title: "Annuler ce repas ?",
      message: `Le repas ${meal} de ${entry.nom_prenom || entry.matricule} du ${displayDate(entry.date)} sera libéré pour une autre attribution.`,
      confirmLabel: "Annuler le repas",
      cancelLabel: "Garder le repas",
      onConfirm: () => void perform(
        () => request(`/cantine/${entry.date}/${encodeURIComponent(entry.matricule)}/annuler`, "POST"),
        "Repas annulé : il est maintenant disponible pour attribution.",
      ),
    });
  };

  const assignMeal = (event) => {
    event.preventDefault();
    if (!assignment || !assignmentForm.matricule || !assignmentForm.nom_prenom.trim()) return;
    const matricule = assignmentForm.matricule.trim().toUpperCase();
    void perform(async () => {
      await request(
        assignment.direct ? `/cantine/${assignment.date}/${encodeURIComponent(assignment.source_matricule)}/attribuer` : `/cantine/disponibles/${assignment.id}/attribuer`,
        "POST",
        { ...assignmentForm, ...(assignment.direct ? { commentaire: assignmentComment.trim() } : {}) },
      );
      setAssignment(null);
      setAssignmentSearch("");
      setAssignmentForm({ matricule: "", nom_prenom: "" });
      setSearch(matricule);
      setMatriculeSearch(matricule);
    }, `Le repas a été attribué au matricule ${matricule}.`);
  };

  const weekRange = `${weekDays[0].toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} – ${weekDays[6].toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}`;

  return (
    <main className={`cantine-page${rhDashboardOpen ? " is-dashboard-open" : ""}`}>
      <style>{CANTINE_STYLES}</style>

      <header className="cantine-header">
        <div>
          <h1>Cantine</h1>
        </div>
        <div className="cantine-header-tools">
          <div className="cantine-week-nav" role="group" aria-label="Navigation par semaine">
            <button type="button" onClick={() => shiftWeek(-1)} aria-label="Semaine précédente">‹</button>
            <strong>{weekRange}</strong>
            {!isCurrentWeek && (
              <button type="button" className="cantine-today-btn" onClick={goToCurrentWeek}>Aujourd’hui</button>
            )}
            <button type="button" onClick={() => shiftWeek(1)} aria-label="Semaine suivante">›</button>
          </div>
          {role === "rh" && (
            <button
              type="button"
              className="cantine-dashboard-toggle"
              aria-label={`Dashboard${pendingEntriesThisWeek.length ? `, ${pendingEntriesThisWeek.length} rajout(s) à valider` : ""}`}
              aria-expanded={rhDashboardOpen}
              aria-controls="cantine-rh-dashboard"
              onClick={() => setRhDashboardOpen((isOpen) => !isOpen)}
            >
              {rhDashboardOpen ? "Retour à Cantine" : "Dashboard"}
              {!rhDashboardOpen && pendingEntriesThisWeek.length > 0 && (
                <span className="cantine-dashboard-count" aria-hidden="true">{pendingEntriesThisWeek.length}</span>
              )}
            </button>
          )}
        </div>
      </header>

      <RhInformationAccess />
      {error && <div className="cantine-message cantine-error" role="alert"><Icon name="warning" />{error}</div>}
      {notice && <div className="cantine-message cantine-success" role="status"><Icon name="check" />{notice}</div>}
      <section className="cantine-roster cantine-choice-link" aria-label="Lien pour choisir la cantine">
        <div className="cantine-choice-link-main">
          <span className="cantine-choice-link-icon" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M7 3v8a2 2 0 0 0 2 2v8" />
              <path d="M7 3v6M11 3v6M9 13V3" />
              <path d="M17 21V3c-2.4 1.5-3.6 4.3-3.6 8H17" />
            </svg>
          </span>
          <div className="cantine-choice-link-copy">
            <span className="cantine-choice-link-eyebrow">ACCÈS RAPIDE · CANTINE</span>
            <h2>Choisissez vos repas en ligne</h2>
            <p>Accédez directement au formulaire officiel de choix de la cantine.</p>
          </div>
        </div>
        {choiceLink && !choiceLinkLoading ? (
          <a className="cantine-choice-link-cta" href={choiceLink} target="_blank" rel="noopener noreferrer">
            Ouvrir le formulaire <span aria-hidden="true">↗</span>
          </a>
        ) : (
          <button className="cantine-choice-link-cta" type="button" disabled>
            Ouvrir le formulaire <span aria-hidden="true">↗</span>
          </button>
        )}
        {choiceLinkLoading ? (
          <p className="cantine-choice-link-empty" role="status">Chargement du lien…</p>
        ) : !choiceLink ? (
          <p className="cantine-choice-link-empty" role="status">Le lien de choix n’a pas encore été configuré par le RH.</p>
        ) : null}
        {choiceLinkError && <p className="cantine-choice-link-empty cantine-choice-link-error" role="alert">{choiceLinkError}</p>}
        {role === "rh" && (
          <form onSubmit={saveChoiceLink}>
            <label htmlFor="cantine-choice-link-input">
              Lien du formulaire de choix
              <span>Ce lien sera disponible sur la page de connexion et dans Cantine pour tous les rôles.</span>
            </label>
            <textarea
              id="cantine-choice-link-input"
              rows={2}
              maxLength={2048}
              value={choiceLinkDraft}
              onChange={(event) => setChoiceLinkDraft(event.target.value)}
              placeholder="https://exemple.mg/choix-cantine"
              disabled={choiceLinkSaving}
            />
            <div className="cantine-choice-link-actions">
              <button type="submit" disabled={choiceLinkSaving || choiceLinkLoading}>
                {choiceLinkSaving ? "Enregistrement…" : "Enregistrer le lien"}
              </button>
            </div>
          </form>
        )}
      </section>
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

      <form className="cantine-search" onSubmit={searchEmployee}>
        <label>
          Rechercher un collaborateur
          <div className="cantine-search-row">
            <input
              value={matriculeSearch || (!search ? ownMatricule : "")}
              onChange={(event) => setMatriculeSearch(event.target.value)}
              placeholder="Ex. CN00514"
              aria-label="Matricule du collaborateur"
              autoComplete="off"
            />
            <button type="submit"><Icon name="search" /> Rechercher</button>
            {search && <button className="cantine-secondary" type="button" onClick={() => {
              setSearch("");
              setMatriculeSearch("");
            }}>Effacer</button>}
          </div>
        </label>
      </form>

      {role === "collaborateur" && mealsLoaded && !selectedMatricule && !error && (
        <section className="cantine-roster" role="status">
          <h2>Votre planning n’a pas été identifié automatiquement</h2>
          <p>Recherchez votre matricule ci-dessus. Si vos choix n’apparaissent pas, demandez au RH de vérifier le matricule associé à votre compte.</p>
        </section>
      )}

      {selectedMatricule && (
        <section className="cantine-employee-week">
          <div className="cantine-section-heading">
            <h2>{selectedEmployeeName || "Collaborateur"} · {search}</h2>
            <span>{selectedEmployeeEntries.length} jour(s) enregistré(s)</span>
          </div>
          <div className="cantine-day-grid">
            {weekDays.map((day, index) => {
              const date = dateKey(day);
              const entry = selectedEmployeeEntries.find((item) => item.date === date);
              const isApprovedCollaboratorAddition = Boolean(
                role === "collaborateur"
                && entry?.rajout
                && entry?.validation === true,
              );
              const personPendingEntries = pendingByMatricule.get(entry?.matricule) || [];
              const eligiblePendingEntries = personPendingEntries;
              const isFirstEligiblePending = eligiblePendingEntries[0]?.date === entry?.date;
              const isComplete = Boolean(entry && hasTimePlanning(entry.planning) && hasMealChoice(entry.choix));
              const isMealAssigned = Boolean(hasMealChoice(entry?.attribution));
              const isApprovedAddition = Boolean(entry?.rajout && entry.validation === true);
              const isGreen = isComplete || isMealAssigned || isApprovedAddition;
              const mealToCancel = hasMealChoice(entry?.attribution) ? entry.attribution : entry?.choix;
              const canCancelMeal = Boolean(
                canManage
                && entry
                && entry.date >= todayKey
                && isComplete
                && hasMealChoice(mealToCancel),
              );
              const stateClass = !entry ? " is-missing" : isGreen ? " is-ready" : " is-warn";
              return (
                <article
                  className={`cantine-day-card${stateClass}${canCancelMeal ? " is-actionable" : ""}${date === todayKey ? " is-today" : ""}${date < todayKey ? " is-past" : ""}`}
                  key={date}
                  role={canCancelMeal ? "button" : undefined}
                  tabIndex={canCancelMeal ? 0 : undefined}
                  aria-label={canCancelMeal
                    ? `Annuler le repas ${mealToCancel} de ${entry.nom_prenom || entry.matricule} le ${displayDate(entry.date)}`
                    : undefined}
                  onClick={(event) => {
                    if (canCancelMeal && !event.target.closest("button")) setMealChoice(entry);
                  }}
                  onKeyDown={(event) => {
                    if (canCancelMeal && event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      setMealChoice(entry);
                    }
                  }}
                >
                  <div className="cantine-day-card-topline">
                    <span className="cantine-day-status">
                      {!entry
                        ? "ABSENT"
                        : isComplete
                          ? "PLANNING ET CHOIX OK"
                          : isApprovedAddition
                            ? "RAJOUTÉ"
                            : isMealAssigned
                              ? "REPAS ATTRIBUÉ"
                              : "À COMPLÉTER"}
                    </span>
                    {date === todayKey && <span className="cantine-today-tag">Aujourd’hui</span>}
                  </div>
                  <h3>{DAY_LABELS[index]}</h3>
                  <small>{day.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</small>
                  {entry ? (
                    <>
                      <p><b>Heure d’entrée</b>{entry.planning || "—"}</p>
                      <p><b>Choix</b>{entry.choix || "Aucun choix"}</p>
                      <p>
                        <b>Attribution</b>
                        {entry.attribution || "Aucun repas"}
                        {entry.attribution_source_matricule && (
                          <small className="cantine-assigned-matricule">
                            Repas libéré par : {entry.attribution_source_matricule}
                          </small>
                        )}
                      </p>
                      {isApprovedCollaboratorAddition && (
                        <span className="cantine-badge cantine-approved" role="status">
                          <Icon name="check" size={15} /> Rajouté par le RH
                        </span>
                      )}
                      {(entry.is_requester || role === "rh") && entry.rajout && <span className={`cantine-badge ${entry.validation ? "cantine-approved" : "cantine-pending"}`}>
                        {entry.validation ? (
                          <><Icon name="check" size={15} /> Rajout validé{hasMealChoice(entry.choix) ? "" : " · choix par défaut"}</>
                        ) : "En attente RH"}
                      </span>}
                      {(entry.is_requester || role === "rh")
                        && (entry.rajout || entry.attribution_source_matricule)
                        && (
                          <span className={`cantine-badge ${entry.copied_at ? "cantine-approved" : "cantine-pending"}`}>
                            {entry.copied_at
                              ? "Validé · vous pouvez passer à la cantine"
                              : entry.validation
                                ? "Validé "
                                : "Demande en attente de validation RH"}
                          </span>
                        )}
                      {role !== "collaborateur" && entry.rajout && entry.commentaire && (
                        <small className="cantine-addition-comment">Commentaire : {entry.commentaire}</small>
                      )}
                      {role === "rh" && entry.rajout && !entry.validation
                        && isFirstEligiblePending && (
                          <div className="cantine-actions">
                            <button type="button" disabled={busy || validating.has(entry.matricule)} onClick={() => validatePendingGroup(entry.matricule, true)}>
                              {validating.has(entry.matricule) ? "Validation…" : `Valider (${eligiblePendingEntries.length})`}
                            </button>
                          </div>
                        )}
                      {role === "rh" && entry.rajout && !entry.validation
                        && personPendingEntries[0]?.date === entry.date && (
                          <div className="cantine-actions">
                            <button className="cantine-reject" type="button" disabled={busy || validating.has(entry.matricule)} onClick={() => validatePendingGroup(entry.matricule, false)}>
                              Tout refuser ({personPendingEntries.length})
                            </button>
                          </div>
                        )}
                      {canCancelMeal && (
                        <span className="cantine-card-action">Cliquer sur cette carte pour annuler et libérer le repas</span>
                      )}
                    </>
                  ) : <p>Aucune ligne pour cette date.</p>}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {role === "rh" && (
        <section
          id="cantine-rh-dashboard"
          className={`cantine-roster cantine-rh-dashboard${rhDashboardOpen ? "" : " is-dashboard-hidden"}`}
          aria-label="Tableau de bord des rajouts Cantine"
        >
          <div className="cantine-section-heading">
            <h2>Tableau de bord des rajouts</h2>
          </div>
          <div className="cantine-rh-stats">
            <article><strong>{totalAdditionsThisWeek}</strong><span>Total des rajouts</span></article>
            <article><strong>{pendingEntriesThisWeek.length}</strong><span>À valider</span></article>
            <article><strong>{approvedAdditionsThisWeek.length}</strong><span>Validés cette semaine</span></article>
          </div>
          {(pendingEntriesThisWeek.length > 0 || mailActionGroups.length > 0) && (
            <div className="cantine-rh-notice" role="status" aria-live="polite">
              {pendingEntriesThisWeek.length} rajout(s) à valider · {mailActionGroups.length} action(s) à copier.
            </div>
          )}
          <nav className="cantine-rh-tabs module-wide-tabs" aria-label="Vues du tableau de bord RH">
            {[
              ["approvals", `À traiter (${pendingEntriesThisWeek.length + mailActionGroups.length})`],
              ["daily", "Rajouts par jour"],
            ].map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                aria-current={rhDashboardTab === tab ? "page" : undefined}
                onClick={() => setRhDashboardTab(tab)}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="cantine-rh-tab-content">
            {rhDashboardTab === "approvals" && (
              <div className="cantine-pending-approvals">
                <h3>Rajouts et attributions à traiter cette semaine</h3>
                <p className="cantine-copy-help">
                  Validez les rajouts, puis copiez les demandes validées. Après la copie, elles quittent automatiquement cette liste.
                </p>
                {pendingGroups.length === 0 && mailActionGroups.length === 0 && (
                  <p className="cantine-empty">Aucun rajout ou attribution à traiter cette semaine.</p>
                )}
                {pendingGroups.map(([matricule, personEntries]) => {
                  const eligibleEntries = personEntries;
                  const name = personEntries[0]?.nom_prenom || "Nom non renseigné";
                  return (
                    <article key={matricule}>
                      <div>
                        <strong>{matricule} - {name}</strong>
                        <span>
                          {personEntries.map((entry) => (
                            `${displayDate(entry.date)}${entry.commentaire ? ` — ${entry.commentaire}` : ""}`
                          )).join(" · ")}
                        </span>
                      </div>
                      <div className="cantine-actions">
                        {eligibleEntries.length > 0 && (
                          <button type="button" disabled={busy || validating.has(matricule)} onClick={() => validatePendingGroup(matricule, true)}>
                            <><Icon name="check" size={16} /> {validating.has(matricule) ? "Validation…" : `Valider (${eligibleEntries.length})`}</>
                          </button>
                        )}
                        <button className="cantine-reject" type="button" disabled={busy || validating.has(matricule)} onClick={() => validatePendingGroup(matricule, false)}>
                          Refuser ({personEntries.length})
                        </button>
                      </div>
                    </article>
                  );
                })}
                {mailActionGroups.map((group) => {
                  const action = group.actions[0];
                  return (
                    <article key={group.id}>
                      <div>
                        <strong>{formatMailActionCopyMessage(group.actions)}</strong>
                        {action.action_type === "attribution" && action.date && (
                          <span style={{ fontWeight: 600 }}>
                            Date du repas : {new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(action.date + "T00:00:00Z"))}
                          </span>
                        )}
                        <span>{action.nom_prenom || "Nom non renseigné"}</span>
                        <small>Validé · à copier</small>
                      </div>
                      <div className="cantine-actions">
                        <button type="button" disabled={busy || copying.has(group.id)} onClick={() => void copyMailAction(group)}>
                          Copier
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {rhDashboardTab === "daily" && (
              <div className="cantine-mail-queue">
                <div className="cantine-mail-queue-header">
                  <h3>Repas et rajouts de la semaine, jour par jour</h3>
                  <span>{weekRange}</span>
                </div>
                <CantineDailyChart days={dailySummaryByDay} />
                <div className="cantine-mail-queue-header">
                  <h3>Matricules ajoutés par jour</h3>
                </div>
                <div className="cantine-rh-daily-scroll" role="region" aria-label="Matricules ajoutés par date" tabIndex={0}>
                  <table className="cantine-rh-daily-table">
                    <thead>
                      <tr>
                        {dailySummaryByDay.map(({ date }) => (
                          <th key={date} scope="col">
                            {new Date(`${date}T00:00:00`).toLocaleDateString("fr-FR", { day: "2-digit", month: "long" })}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        {dailySummaryByDay.map(({ date, matricules }) => (
                          <td key={date}>
                            {matricules.length === 0 ? (
                              <span>—</span>
                            ) : (
                              <div className="cantine-rh-daily-people">
                                {matricules.map((matricule, index) => (
                                  <span key={`${matricule}-${index}`}>{matricule}</span>
                                ))}
                              </div>
                            )}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {canManage && (
        <div className="cantine-columns">
          {additionFormOpen ? (
            <form id="cantine-addition-form" className="cantine-addition cantine-simple-add" onSubmit={addCantineEntries}>
              <div className="cantine-addition-form-heading">
                <h2>Demande de rajout</h2>
                <button type="button" className="cantine-secondary" onClick={closeAdditionForm}>Fermer</button>
              </div>
            <p>Recherchez un collaborateur ou créez-le, puis choisissez les jours concernés (aujourd’hui ou à venir).</p>
            <label>
              Collaborateur
              <input
                value={additionCollaboratorSearch}
                onChange={(event) => {
                  setAdditionCollaboratorSearch(event.target.value);
                  setAdditionDates([]);
                  setAddition(EMPTY_ADDITION);
                  setAdditionSearchMessage("");
                }}
                placeholder="Matricule ou nom"
                autoComplete="off"
                disabled={addition.collaborator === "__new__"}
              />
            </label>
            {addition.collaborator !== "__new__" && !addition.matricule && (
              <button type="button" className="cantine-secondary" disabled={busy} onClick={searchAdditionCollaborator}>
                <Icon name="search" /> Rechercher
              </button>
            )}
            {additionSuggestions.length > 0 && (
              <ul className="cantine-suggestions" aria-label="Résultats de recherche">
                {additionSuggestions.map((person) => (
                  <li key={person.matricule}>
                    <button type="button" onClick={() => selectCollaborator(person)}>
                      <span className="cantine-avatar">{initials(person.nom_prenom)}</span>
                      <span><strong>{person.matricule}</strong> · {person.nom_prenom || "Nom non renseigné"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {additionSearchMessage && addition.collaborator !== "__new__" && (
              <p className="cantine-collaborator-empty" role="status">{additionSearchMessage}</p>
            )}
            {addition.collaborator === "__new__" && <>
              <label>
                Matricule
                <input required maxLength={50} value={addition.matricule} onChange={(event) => setAddition({ ...addition, matricule: event.target.value })} />
              </label>
              <label>
                Nom et prénom
                <input required maxLength={255} value={addition.nom_prenom} onChange={(event) => setAddition({ ...addition, nom_prenom: event.target.value })} />
              </label>
              <button
                type="button"
                className="cantine-new-collaborator"
                onClick={() => {
                  setAddition(EMPTY_ADDITION);
                  setAdditionCollaboratorSearch("");
                  setAdditionSearchMessage("");
                  setAdditionDates([]);
                }}
              >
                ← Choisir un collaborateur existant
              </button>
            </>}
            {addition.matricule && addition.collaborator !== "__new__" && (
              <p className="cantine-selected-person">
                <span className="cantine-avatar">{initials(addition.nom_prenom)}</span>
                {addition.matricule} - {addition.nom_prenom || "Nom non renseigné"}
              </p>
            )}
            <label>
              Commentaire obligatoire
              <select
                required
                value={addition.commentaire}
                onChange={(event) => setAddition({ ...addition, commentaire: event.target.value })}
              >
                <option value="">Sélectionnez un motif</option>
                <option value="N'a pas de choix">N'a pas de choix</option>
                <option value="Pas de planning">Pas de planning</option>
              </select>
            </label>
            <fieldset className="cantine-day-picker">
              <legend>Jours concernés</legend>
              {selectableWeekDays.map((day) => {
                const index = weekDays.findIndex((weekDay) => dateKey(weekDay) === dateKey(day));
                const date = dateKey(day);
                const existingEntry = entries.find((entry) => (
                  String(entry.matricule || "").trim().toUpperCase() === addition.matricule.trim().toUpperCase()
                  && entry.date === date
                ));
                const hasMealAlready = hasMealChoice(existingEntry?.attribution)
                  || (hasTimePlanning(existingEntry?.planning) && hasMealChoice(existingEntry?.choix));
                const existingAddition = Boolean(existingEntry?.rajout);
                const unavailable = hasMealAlready || existingAddition;
                return (
                  <button
                    className={additionDates.includes(date) ? "is-selected" : ""}
                    key={date}
                    type="button"
                    aria-pressed={additionDates.includes(date)}
                    disabled={!addition.matricule || unavailable}
                    title={
                      hasMealAlready
                        ? "Une commande existe déjà pour ce collaborateur"
                        : existingEntry?.rajout && existingEntry.validation === false
                          ? "Un rajout attend la validation RH"
                          : existingAddition
                            ? "Un rajout est déjà enregistré pour cette date"
                          : undefined
                    }
                    onClick={() => toggleAdditionDate(date)}
                  >{DAY_LABELS[index]}</button>
                );
              })}
              {selectableWeekDays.length === 0 && (
                <p className="cantine-collaborator-empty">Aucun jour à venir dans cette semaine. Passez à la semaine suivante.</p>
              )}
            </fieldset>
            {additionDates.length > 0 && (
              <p className="cantine-selected-person">
                <Icon name="calendar" /> {additionDates.length} jour(s) sélectionné(s) : {additionDates.map(displayDate).join(", ")}
              </p>
            )}
            <button type="submit" disabled={busy || !addition.matricule || !addition.commentaire || additionDates.length === 0}>
              {busy ? "Envoi en cours…" : role === "rh" ? "Ajouter et valider" : "Envoyer au RH pour validation"}
            </button>
            {(role === "production" || role === "support") && <small>Les rajouts seront soumis à la validation du RH.</small>}
            </form>
          ) : (
            <section className="cantine-addition cantine-simple-add cantine-addition-actions" aria-label="Créer une demande de rajout">
              <h2>Ajouter un repas à la cantine</h2>
              <p>Ouvrez un formulaire pour demander un rajout ou créer un nouveau collaborateur avec son rajout.</p>
              <button type="button" onClick={openAdditionForm}>Demande de rajout</button>
              <button type="button" className="cantine-new-collaborator" onClick={openNewCollaboratorForm}>
                Nouveau collaborateur
              </button>
            </section>
          )}

          <section className="cantine-roster cantine-available">
            <div className="cantine-section-heading">
              <h2>Repas disponibles</h2>
              <span>{availableMeals.length} repas</span>
            </div>
            {!mealsLoaded ? (
              <p className="cantine-empty" role="status">Chargement des repas disponibles…</p>
            ) : mealsLoadFailed ? (
              <p className="cantine-message cantine-error" role="status">
                Impossible d’afficher les repas disponibles. Consultez le message d’erreur ci-dessus.
              </p>
            ) : availableMeals.length === 0 ? (
              <p className="cantine-empty">Aucun repas annulé à attribuer aujourd’hui ou dans les jours à venir.</p>
            ) : (
              <div className="cantine-available-list">
                {availableMeals.map((meal) => (
                  <article key={meal.id}>
                    <div><strong>{meal.repas}</strong><small>{displayDate(meal.date)} · libéré par {meal.source_matricule}</small></div>
                    <button type="button" disabled={busy} onClick={() => {
                      setAssignment(meal);
                      setAssignmentSearch("");
                      setAssignmentForm({ matricule: "", nom_prenom: "" });
                    }}>Attribuer</button>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {role === "collaborateur" && (
        <aside className="cantine-note" role="note">
          <span className="cantine-note-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5" />
              <path d="M12 8h.01" />
            </svg>
          </span>
          <div className="cantine-note-copy">
            <strong>Information cantine</strong>
            <p>Les choix des collaborateurs sont visibles par tous. Contactez votre manager si une ligne est absente ou sans repas attribué.</p>
          </div>
        </aside>
      )}

      {mealChoice && (
        <div className="cantine-dialog-backdrop" role="presentation">
          <div className="cantine-dialog" role="dialog" aria-label="Gestion du repas">
            <h2>Gestion du repas</h2><p>{displayDate(mealChoice.date)} · {mealChoice.nom_prenom || mealChoice.matricule}</p>
            <div className="cantine-dialog-actions" style={{ flexWrap: "wrap" }}>
              <button type="button" onClick={() => { const entry = mealChoice; setMealChoice(null); cancel(entry); }}>Annuler la cantine</button>
              <button type="button" className="cantine-secondary" onClick={() => setMealChoice(null)}>Garder la cantine</button>
              <button type="button" onClick={() => { setAssignment({ direct: true, source_matricule: mealChoice.matricule, date: mealChoice.date, repas: hasMealChoice(mealChoice.attribution) ? mealChoice.attribution : mealChoice.choix }); setAssignmentComment(""); setAssignmentSearch(""); setAssignmentForm({ matricule: "", nom_prenom: "" }); setMealChoice(null); }}>Attribuer</button>
            </div>
          </div>
        </div>
      )}
      {assignment && (
        <div className="cantine-dialog-backdrop" role="presentation" onClick={(event) => {
          if (event.target === event.currentTarget) setAssignment(null);
        }}>
          <form className="cantine-dialog" onSubmit={assignMeal} aria-labelledby="cantine-assign-title">
            <h2 id="cantine-assign-title">Attribuer un repas</h2>
            <p>{assignment.repas} · {displayDate(assignment.date)}</p>
            {!assignmentForm.matricule ? (
              <>
                <label>
                  Rechercher un collaborateur existant
                  <input
                    required
                    autoFocus
                    value={assignmentSearch}
                    onChange={(event) => setAssignmentSearch(event.target.value)}
                    placeholder="Matricule ou nom"
                    autoComplete="off"
                  />
                </label>
                {assignmentSuggestions.length > 0 && (
                  <ul className="cantine-suggestions" aria-label="Collaborateurs existants">
                    {assignmentSuggestions.map((person) => (
                      <li key={person.matricule}>
                        <button
                          type="button"
                          onClick={() => {
                            setAssignmentForm({
                              matricule: person.matricule,
                              nom_prenom: person.nom_prenom || "",
                            });
                            setAssignmentSearch(`${person.matricule} - ${person.nom_prenom || "Nom non renseigné"}`);
                          }}
                        >
                          <span className="cantine-avatar">{initials(person.nom_prenom)}</span>
                          <span><strong>{person.matricule}</strong> · {person.nom_prenom || "Nom non renseigné"}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {assignmentSearch.trim() && assignmentSuggestions.length === 0 && (
                  <p className="cantine-collaborator-empty" role="status">
                    Aucun collaborateur correspondant dans la base Cantine.
                  </p>
                )}
              </>
            ) : (
              <div className="cantine-selected-person">
                <span className="cantine-avatar">{initials(assignmentForm.nom_prenom)}</span>
                <span>{assignmentForm.matricule} - {assignmentForm.nom_prenom || "Nom non renseigné"}</span>
                <button
                  type="button"
                  className="cantine-secondary"
                  onClick={() => {
                    setAssignmentForm({ matricule: "", nom_prenom: "" });
                    setAssignmentSearch("");
                  }}
                >
                  Changer
                </button>
              </div>
            )}
            {assignmentForm.matricule && !assignmentForm.nom_prenom && (
              <label>
                Nom et prénom
                <input
                  required
                  maxLength={255}
                  value={assignmentForm.nom_prenom}
                  onChange={(event) => setAssignmentForm({ ...assignmentForm, nom_prenom: event.target.value })}
                />
              </label>
            )}
            {assignment.direct && <label>Commentaire obligatoire<input required maxLength={1000} value={assignmentComment} onChange={event => setAssignmentComment(event.target.value)} /></label>}
            {assignmentRecipientBlocked && (
              <p className="cantine-collaborator-empty" role="alert">
                {assignmentRecipientBlocked}
              </p>
            )}
            <div className="cantine-dialog-actions">
              <button type="button" className="cantine-secondary" onClick={() => {
                setAssignment(null);
                setAssignmentSearch("");
                setAssignmentForm({ matricule: "", nom_prenom: "" });
              }}>Annuler</button>
              <button type="submit" disabled={busy || !assignmentForm.matricule || !assignmentForm.nom_prenom.trim() || Boolean(assignmentRecipientBlocked) || (assignment.direct && !assignmentComment.trim())}>
                {busy ? "Attribution…" : "Valider l’attribution"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}