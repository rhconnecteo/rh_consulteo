import assert from "node:assert/strict";
import {test} from "node:test";
import {profileMetrics} from "./profileMetrics.js";
test("distinct people per group and RM duration, only confirmed appointments",()=>{
 const rows=[{matricule:"CN1",statut:"CDI",validation_rh:true,aller_ostie:true,resultat:"RM",nombre_jour_absence:1.5},{matricule:"cn1",statut:"CDI",validation_rh:true,resultat:"RM",nombre_jour_absence:2},{matricule:"CN2",statut:"CDI",validation_rh:false,resultat:"RM",nombre_jour_absence:4},{matricule:"CN3",statut:null,validation_rh:true,aller_ostie:true}];
 assert.deepEqual(profileMetrics(rows,"statut").find(x=>x.label==="CDI"),{label:"CDI",appointments:3,planned:1,actual:1,rm:1,rmDays:3.5});
 assert.equal(profileMetrics(rows,"statut").find(x=>x.label==="Non renseigné").planned,1);
});
