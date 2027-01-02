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

export function workflowProgress(data) {
  const stages = [
    ["reception","Réception","Réception de la demande",!!data.reception_demande,true],
    ["demex","Remise DEMEX","DEMEX remise",!!data.date_reelle_demex,!!data.reception_demande],
    ["response","Réponse DEMEX","Réception de réponse DEMEX",!!data.date_reception_reponse_demex,!!data.date_reelle_demex],
    ["analysis","Analyse","Analyse de la réponse",data.faute_qualifiee!=null,!!data.date_reception_reponse_demex],
  ];
  const epl=data.decision==="Procédure EPL", direct=["Sanction 1er degré","Sanction 2e degré"].includes(data.decision);
  const suspension=(epl&&data.resultat_epl==="Mise à pied")||(direct&&data.type_sanction==="Mise à pied");
  const periodSaved=!!data.date_debut_mise_a_pied&&!!data.date_fin_mise_a_pied;
  if (!noSanction(data)) {
    stages.push(["decision","Décision",data.decision?"Décision":"En attente de décision",!!data.decision&&(epl||!!data.type_sanction),data.faute_qualifiee===true]);
    if(epl) {
      stages.push(["convocation","Convocation EPL","Convocation EPL",!!data.date_convocation_epl,true]);
      stages.push(["epl","EPL réalisé","EPL réalisé",!!data.date_reelle_epl&&!!data.resultat_epl,!!data.date_convocation_epl]);
    }
    if(suspension) stages.push(["suspension","Mise à pied","Période de mise à pied",periodSaved,true]);
    stages.push(["notification","Notification","Notification de la sanction",!!(epl?data.date_notification_finale:data.date_notification_degre)&&!!data.date_cloture,(!suspension||periodSaved)&&((direct&&!!data.type_sanction)||(epl&&!!data.resultat_epl))]);
  }
  stages.push(["closure","Clôture","Dossier clôturé",!!data.date_cloture,noSanction(data)&&!!data.date_cloture]);
  const active=stages.find(([,,,done,available])=>!done&&available);
  return stages.map(([id,label,title,done,available])=>({id,label,title,done,available,state:done?"done":!data.date_cloture&&active?.[0]===id?"current":"waiting"}));
}
