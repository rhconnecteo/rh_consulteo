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
