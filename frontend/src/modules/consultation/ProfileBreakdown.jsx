import {useMemo,useState} from "react";
import {profileMetrics} from "./profileMetrics.js";
const tabs=[["rattachement","Rattachement"],["fonction","Fonction"],["statut","Statut"]];
const metrics=[["planned","Personnes avec RDV confirmé","#08766f"],["actual","Personnes passées au RH pour le billet","#3169a3"],["rm","Personnes en repos médical","#9363b3"],["rmDays","Jours de repos médical prescrits","#b16f29"]];
const number=n=>Number(n).toLocaleString("fr-FR");
export default function ProfileBreakdown({rows}){
  const [dimension,setDimension]=useState("rattachement"),[metric,setMetric]=useState("planned"),[page,setPage]=useState(0);
  const data=useMemo(()=>profileMetrics(rows,dimension).sort((a,b)=>b[metric]-a[metric]||a.label.localeCompare(b.label,"fr")),[rows,dimension,metric]);
  const pages=Math.max(1,Math.ceil(data.length/10)),index=Math.min(page,pages-1),visible=data.slice(index*10,index*10+10);
  const [,label,color]=metrics.find(m=>m[0]===metric),max=Math.max(1,...data.map(d=>d[metric]));
  return <section style={{background:"#fff",border:"1px solid #dce8e6",borderRadius:16,padding:18,margin:"18px 0",display:"grid",gap:13}}>
    <div><h3 style={{margin:"0 0 4px",color:"#14343b"}}>Consultations et repos médicaux par population</h3><p style={{margin:0,fontSize:12,color:"#526963"}}>Personnes distinctes par groupe · période sélectionnée · les anciens dossiers enrichis utilisent la base actuelle.</p></div>
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>{tabs.map(([key,name])=><button type="button" key={key} aria-pressed={dimension===key} onClick={()=>{setDimension(key);setPage(0);}} style={{padding:"8px 13px",borderRadius:9,border:"1px solid #d5e3e0",background:dimension===key?"#08766f":"#f0f6f5",color:dimension===key?"white":"#194a49",fontWeight:700}}>{name}</button>)}</div>
    <label style={{fontSize:12,fontWeight:700,color:"#526963"}}>Indicateur <select value={metric} onChange={e=>{setMetric(e.target.value);setPage(0);}} style={{marginLeft:9,padding:8,border:"1px solid #d5e3e0",borderRadius:8,maxWidth:"100%"}}>{metrics.map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
    {visible.length?<div style={{display:"grid",gap:9}} aria-label={label}>{visible.map(g=><div key={g.label} style={{display:"grid",gridTemplateColumns:"minmax(100px,30%) minmax(0,1fr) 48px",gap:10,alignItems:"center",fontSize:12}}><strong style={{overflowWrap:"anywhere"}}>{g.label}</strong><div style={{height:18,borderRadius:6,background:"#edf3f2",overflow:"hidden"}}><div style={{height:"100%",width:(g[metric]/max*100)+"%",background:color,borderRadius:6}}/></div><strong style={{textAlign:"right"}}>{number(g[metric])}</strong></div>)}</div>:<p>Aucun rendez-vous dans cette période.</p>}
    <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}><thead><tr>{[tabs.find(t=>t[0]===dimension)[1],"RDV","Confirmés (pers.)","Billets (pers.)","RM (pers.)","RM (jours)"].map(x=><th key={x} style={{padding:9,textAlign:"left",background:"#f1f6f5"}}>{x}</th>)}</tr></thead><tbody>{visible.map(g=><tr key={g.label}>{[g.label,g.appointments,g.planned,g.actual,g.rm,g.rmDays].map((v,i)=><td key={i} style={{padding:9,borderBottom:"1px solid #e4eeec"}}>{typeof v==="number"?number(v):v}</td>)}</tr>)}</tbody></table></div>
    {data.length>10&&<div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><button type="button" disabled={!index} onClick={()=>setPage(index-1)}>Précédent</button><small>Page {index+1}/{pages} · {data.length} groupes</small><button type="button" disabled={index+1>=pages} onClick={()=>setPage(index+1)}>Suivant</button></div>}
  </section>;
}
