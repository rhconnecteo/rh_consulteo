export function profileMetrics(rows, dimension) {
  if (!["statut","fonction","rattachement"].includes(dimension)) throw new Error("Dimension invalide");
  const groups = new Map();
  for(const row of rows) {
    const label=String(row[dimension]??"").trim()||"Non renseigné";
    if(!groups.has(label))groups.set(label,{label,appointments:0,planned:new Set(),actual:new Set(),rm:new Set(),rmDays:0});
    const group=groups.get(label), id=String(row.matricule??"").trim().toUpperCase();
    group.appointments++;
    if(!row.validation_rh)continue;
    if(id)group.planned.add(id);
    if(id&&row.aller_ostie)group.actual.add(id);
    if(row.resultat==="RM"){if(id)group.rm.add(id);group.rmDays+=Math.max(0,Number(row.nombre_jour_absence)||0);}
  }
  return [...groups.values()].map(g=>({label:g.label,appointments:g.appointments,planned:g.planned.size,actual:g.actual.size,rm:g.rm.size,rmDays:g.rmDays})).sort((a,b)=>b.planned-a.planned||b.rm-a.rm||a.label.localeCompare(b.label,"fr"));
}
