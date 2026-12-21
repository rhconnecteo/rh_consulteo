// The draft preview must not use a deadline for a different, saved decision.
// For direct sanctions the backend supplies the authoritative J+6 working-day
// deadline. For an unsaved EPL date, use the same working-day calendar as the
// backend and Madagascar local dates; the backend recalculates on submission.
export function notificationDeadline(data, draft) {
  if (["Sanction 1er degré", "Sanction 2e degré"].includes(draft.decision)) {
    return data.echeance_notification_degre ??
      (["Sanction 1er degré", "Sanction 2e degré"].includes(data.decision)
        ? data.echeance_notification ?? null : null);
  }
  if (draft.decision !== "Procédure EPL" || !draft.date_reelle_epl) return null;
  if (data.decision === "Procédure EPL" && data.date_reelle_epl && data.echeance_notification) {
    return data.echeance_notification;
  }
  // Do not guess the holiday calendar (e.g. with an older backend).
  if (!Array.isArray(data.jours_feries)) return null;
  const localDay = draft.date_reelle_epl.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(localDay)) return null;
  const day = new Date(localDay + "T00:00:00Z");
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== localDay) return null;
  const holidays = new Set(data.jours_feries);
  let remaining = 3;
  while (remaining > 0) {
    day.setUTCDate(day.getUTCDate() + 1);
    const weekday = day.getUTCDay();
    if (weekday !== 0 && weekday !== 6 && !holidays.has(day.toISOString().slice(0, 10))) {
      remaining -= 1;
    }
  }
  return day.toISOString().slice(0, 10) + "T23:59:59+03:00";
}
