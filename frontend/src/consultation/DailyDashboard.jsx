import { useMemo, useState } from "react";
import "./dashboard.css";

const groups = [
  { key: "consultation", label: "Consultation" },
  { key: "RM", label: "Repos médical" },
  { key: "M", label: "Assistance maternelle / paternelle" },
];
const fmt = n => Number(n).toLocaleString("fr-FR");
const dateLabel = d => new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { weekday:"short", day:"numeric", month:"short" });
export function absenceDays(r) { return Number(r.nombre_jour_absence) || 0; }
export function uniquePeople(rows, result) { return new Set(rows.filter(r=>r.validation_rh && r.resultat===result).map(r=>String(r.matricule??"").trim().toUpperCase()).filter(Boolean)).size; }
export function durationTotal(rows, result) { return rows.filter(r=>r.validation_rh && r.resultat===result).reduce((sum,r)=>sum+absenceDays(r),0); }

export default function DailyDashboard({ rows, getDate, onOpen, from, to }) {
  const [page,setPage] = useState(0);
  const days = useMemo(()=>{
    const map = new Map();
    for(const r of rows) {
      const date = getDate(r);
      if(!date) continue;
      if(!map.has(date)) map.set(date,[]);
      map.get(date).push(r);
    }
    const keys=[...map.keys()].sort();
    const start=from||keys[0], end=to||keys.at(-1);
    if(!start||!end||start>end) return [];
    const out=[];
    for(let d=new Date(start+"T12:00:00Z"); d<=new Date(end+"T12:00:00Z"); d.setUTCDate(d.getUTCDate()+1)){
      const key=d.toISOString().slice(0,10);
      out.push([key,map.get(key)||[]]);
    }
    return out;
  },[rows,getDate,from,to]);
  const last=Math.max(0,Math.ceil(days.length/7)-1), index=Math.min(page,last);
  const visible=days.slice(index*7,index*7+7);
  const summary = rs => groups.map(g=>{const matches=rs.filter(r=>r.validation_rh&&r.resultat===g.key);return g.label+" : "+matches.length+" RDV"+(g.key==="consultation"?"":" · "+uniquePeople(matches,g.key)+" pers. · "+fmt(durationTotal(matches,g.key))+" j");}).join(" | ");
  return <section className="consult-daily">
    <header><div><h3>Suivi journalier des résultats</h3><p>Durées prescrites à la date du rendez-vous · cliquez sur un matricule pour ouvrir le dossier.</p></div><div className="consult-nav"><button type="button" disabled={!index} onClick={()=>setPage(index-1)} aria-label="Période précédente">‹</button><span>{index+1} / {last+1}</span><button type="button" disabled={index>=last} onClick={()=>setPage(index+1)} aria-label="Période suivante">›</button></div></header>
    {visible.length ? <><div className="consult-summary"><strong>Toute la période</strong> {summary(rows)}<br/><strong>7 jours affichés</strong> {summary(visible.flatMap(([,rs])=>rs))}</div><div className="consult-daily-scroll"><table><thead><tr><th>Résultat</th>{visible.map(([d])=><th key={d}>{dateLabel(d)}</th>)}</tr></thead><tbody>{groups.map(g=><tr key={g.key}><th scope="row">{g.label}</th>{visible.map(([d,rs])=>{const items=rs.filter(r=>r.validation_rh&&r.resultat===g.key);return <td key={d}><div className="consult-day-count">{items.length} dossier(s)</div>{items.map(r=><button type="button" className={"consult-person "+g.key} key={r.id} onClick={()=>onOpen(r.id)}>{r.matricule}{g.key!=="consultation"&&<small>{r.nombre_jour_absence==null?"Durée inconnue":fmt(absenceDays(r))+" j"}</small>}</button>)}</td>})}</tr>)}</tbody></table></div></>:<p>Aucun rendez-vous sur cette période.</p>}
    <CombinedChart days={visible}/>
  </section>;
}
function CombinedChart({days}){
  if(!days.length)return null;
  const data=days.map(([date,rows])=>({date,appointments:rows.length,consultation:rows.filter(r=>r.validation_rh&&r.resultat==="consultation").length,RM:uniquePeople(rows,"RM"),M:uniquePeople(rows,"M"),rmDays:durationTotal(rows,"RM"),mDays:durationTotal(rows,"M")}));
  const lines=[["appointments","RDV","#245b91"],["consultation","Consultations","#08766f"],["RM","Personnes RM","#95601b"],["M","Personnes assistance","#a34469"]];
  const bars=[["rmDays","Jours RM","#a58bd0"],["mDays","Jours assistance","#72b8c4"]];
  const max=Math.max(1,...data.flatMap(d=>lines.map(([k])=>d[k]))), maxDays=Math.max(1,...data.flatMap(d=>bars.map(([k])=>d[k])));
  const x=i=>65+(i+.5)*690/data.length, y=v=>215-v/max*170, yd=v=>215-v/maxDays*170;
  return <div className="consult-combo"><h3>Évolution journalière · volumes et durées</h3><div className="consult-legend">{[...lines,...bars].map(([k,l,c])=><span key={k}><i style={{background:c}}/>{l}</span>)}</div><svg viewBox="0 0 820 255" role="img" aria-label="Courbes des volumes et barres des jours prescrits, deux axes"><text x="12" y="18" fontSize="11">Volumes</text><text x="770" y="18" fontSize="11">Jours</text>{[0,.25,.5,.75,1].map(t=><g key={t}><line x1="65" x2="755" y1={y(max*t)} y2={y(max*t)} stroke="#d4e2e2"/><text x="55" y={y(max*t)+4} textAnchor="end" fontSize="10">{fmt(Math.round(max*t*100)/100)}</text><text x="765" y={y(max*t)+4} fontSize="10">{fmt(Math.round(maxDays*t*100)/100)}</text></g>)}{data.map((d,i)=><g key={d.date}>{bars.map(([k,l,c],j)=><rect key={k} x={x(i)-20+j*21} y={yd(d[k])} width="19" height={215-yd(d[k])} rx="4" fill={c} opacity=".75"><title>{l}: {fmt(d[k])}</title></rect>)}<text x={x(i)} y="237" textAnchor="middle" fontSize="10">{d.date.slice(8)}/{d.date.slice(5,7)}</text></g>)}{lines.map(([k,l,c])=><g key={k}><polyline points={data.map((d,i)=>x(i)+","+y(d[k])).join(" ")} stroke={c} strokeWidth="2.5" fill="none"/>{data.map((d,i)=><circle key={d.date} cx={x(i)} cy={y(d[k])} r="3.5" fill={c}><title>{l}: {d[k]}</title></circle>)}</g>)}</svg></div>;
}
