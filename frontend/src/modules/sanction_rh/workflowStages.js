// A stage save sends the existing persisted values plus only that stage's changes.
const fields = {
  reception: ["reception_demande"],
  demex: ["date_reelle_demex"],
  response: ["date_reception_reponse_demex"],
  analysis: ["analyse_reponse", "faute_qualifiee"],
  decision: ["decision", "type_sanction"],
  convocation: ["date_convocation_epl"],
  epl: ["date_reelle_epl", "resultat_epl"],
  suspension: ["date_debut_mise_a_pied", "date_fin_mise_a_pied"],
  notification: ["date_notification_degre", "date_notification_finale"],
  observations: ["observations_rh"],
  closure: ["cloturer"],
};
export function stagePayload(saved, stage, changes) {
  const keys = fields[stage];
  if (!keys) throw new Error("Étape inconnue");
  const payload = Object.fromEntries(Object.values(fields).flat().map(k => [k, saved[k] ?? null]));
  payload.reception_demande = !!saved.reception_demande;
  payload.cloturer = false;
  for (const key of keys) if (Object.hasOwn(changes, key)) payload[key] = changes[key];
  // For EPL, the backend derives type_sanction from resultat_epl.
  if (payload.decision === "Procédure EPL") payload.type_sanction = payload.resultat_epl;
  return payload;
}
export const noSanction = data => data.faute_qualifiee === false || data.decision === "Sans sanction";
