import assert from "node:assert/strict";
import { test } from "node:test";
import { notificationDeadline } from "./notificationDeadline.js";

const base = {
  decision: null,
  echeance_notification: null,
  echeance_notification_degre: "2026-12-29T23:59:59.999999+03:00",
  jours_feries: ["2026-12-21"],
};

test("direct sanction deadline is shown immediately, before saving the decision", () => {
  for (const decision of ["Sanction 1er degré", "Sanction 2e degré"]) {
    assert.equal(notificationDeadline(base, { decision }), base.echeance_notification_degre);
  }
});

test("no notification due for no sanction or an EPL without its actual date", () => {
  assert.equal(notificationDeadline(base, { decision: "Sans sanction" }), null);
  assert.equal(notificationDeadline(base, { decision: "Procédure EPL", date_reelle_epl: "" }), null);
});

test("a draft EPL deadline skips weekends and configured holidays", () => {
  assert.equal(notificationDeadline(base, {
    decision: "Procédure EPL", date_reelle_epl: "2026-12-18T15:30",
  }), "2026-12-24T23:59:59+03:00");
});

test("an already validated EPL displays the server deadline", () => {
  const data = { ...base, decision: "Procédure EPL", date_reelle_epl: "2026-12-18T15:30:00+03:00", echeance_notification: "2026-12-24T23:59:59.999999+03:00" };
  assert.equal(notificationDeadline(data, { decision: "Procédure EPL", date_reelle_epl: "2026-12-18T15:30" }), data.echeance_notification);
  assert.equal(notificationDeadline(data, { decision: "Sanction 2e degré" }), data.echeance_notification_degre);
});

test("old backend without holiday calendar does not fabricate an EPL deadline", () => {
  assert.equal(notificationDeadline({}, { decision: "Procédure EPL", date_reelle_epl: "2026-12-18T15:30" }), null);
});

import { stagePayload, noSanction, workflowProgress } from "./workflowStages.js";
test("saving an HRO stage retains saved fields and ignores unrelated draft edits", () => {
  const saved = { reception_demande:true, date_reelle_demex:"2026-12-18T09:00:00+03:00", observations_rh:"Note", faute_qualifiee:null };
  const payload = stagePayload(saved, "response", {date_reception_reponse_demex:"2026-12-19T09:00:00+03:00", decision:"Sanction 1er degré", observations_rh:"Unsaved"});
  assert.equal(payload.date_reelle_demex, saved.date_reelle_demex);
  assert.equal(payload.date_reception_reponse_demex,"2026-12-19T09:00:00+03:00");
  assert.equal(payload.observations_rh,"Note");
  assert.equal(payload.decision,null);
  assert.equal(payload.cloturer,false);
});
test("no sanction is terminal, while qualifying a fault is not", () => {
  assert.equal(noSanction({faute_qualifiee:false}),true);
  assert.equal(noSanction({decision:"Sans sanction"}),true);
  assert.equal(noSanction({faute_qualifiee:true}),false);
  assert.equal(noSanction({faute_qualifiee:null}),false);
});
test("EPL result is preserved across notification and closure saves", () => {
  const saved={decision:"Procédure EPL",resultat_epl:"Mise à pied",date_debut_mise_a_pied:"2026-12-20",date_fin_mise_a_pied:"2026-12-21"};
  const payload=stagePayload(saved,"notification",{date_notification_finale:"2026-12-19T12:00:00+03:00"});
  assert.equal(payload.type_sanction,"Mise à pied");
  assert.equal(payload.date_debut_mise_a_pied,saved.date_debut_mise_a_pied);
  assert.equal(stagePayload({...saved,...payload},"closure",{cloturer:true}).cloturer,true);
});

test("HRO progress stops after no fault and omits all sanction steps", () => {
  const data={reception_demande:true,date_reelle_demex:"date",date_reception_reponse_demex:"date",faute_qualifiee:false,decision:"Sans sanction",date_cloture:"date"};
  assert.deepEqual(workflowProgress(data).map(x=>x.id),["reception","demex","response","analysis","closure"]);
  assert.ok(workflowProgress(data).every(x=>x.done));
});
test("HRO progress distinguishes a saved convocation from an actual EPL", () => {
  const data={reception_demande:true,date_reelle_demex:"date",date_reception_reponse_demex:"date",faute_qualifiee:true,decision:"Procédure EPL",date_convocation_epl:"date"};
  const progress=workflowProgress(data);
  assert.equal(progress.find(x=>x.id==="convocation").state,"done");
  assert.equal(progress.find(x=>x.id==="epl").state,"current");
  assert.equal(progress.find(x=>x.id==="notification").state,"waiting");
});
