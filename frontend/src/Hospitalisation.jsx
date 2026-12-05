import { useEffect, useMemo, useState } from "react";
import "./hospitalisation.css";

import { EMPTY, fields, today, ongoing, days } from "./absences/utils";
import Breakdown from "./absences/Breakdown";

export default function Hospitalisation({token,onLogout,category="hospitalisation"}) {
  const absence=category!=="hospitalisation";
  const maternity=category==="conge-maternite";
  const title=category==="arret-maladie"?"Arrêt maladie":category==="conge-maternite"?"Congé de maternité":"Hospitalisation";
  const endpoint=absence?"/absences/"+category:"/hospitalisation";
  const empty=absence?{...EMPTY,date_fin_prevue:"",justificatif:"En attente",prolongation:"Non",observation:""}:EMPTY;
  const visibleFields=absence?[...fields.slice(0,-1),["date_fin_prevue","Date de fin prévue (facultative)"],["date_retour","Date de reprise effective (facultative)"]]:fields;
  const [rows,setRows]=useState([]);
  const [form,setForm]=useState(empty);
  const [editing,setEditing]=useState(null);
  const [viewing,setViewing]=useState(null);
  const [formOpen,setFormOpen]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [search,setSearch]=useState("");
  const [department,setDepartment]=useState("");
  const [month,setMonth]=useState("");
  const t=today();
  useEffect(()=>{
    const controller=new AbortController();
    fetch(endpoint,{headers:{Authorization:"Bearer "+token},signal:controller.signal})
      .then(async r=>{if(r.status===401){onLogout();return null;}if(!r.ok)throw Error("Chargement impossible ("+r.status+")");return r.json();})
      .then(data=>{if(data)setRows(data);})
      .catch(e=>{if(e.name!=="AbortError")setError(e.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[token,onLogout,endpoint]);
  const filtered=useMemo(()=>rows.filter(r=>(!department||r.rattachement===department)&&(!month||r.date_debut.startsWith(month))&&(!search||[r.matricule,r.nom_prenoms,r.fonction].some(v=>v.toLowerCase().includes(search.toLowerCase())))),[rows,department,month,search]);
  const active=filtered.filter(r=>ongoing(r,t)).length;
  const returned=filtered.filter(r=>r.date_retour&&r.date_retour<=t).length;
  const totalDays=filtered.reduce((n,r)=>n+days(r,t),0);
  async function save(e){
    e.preventDefault();setSaving(true);setError("");setNotice("");
    try{
      const response=await fetch(endpoint+(editing===null?"":"/"+editing),{method:editing===null?"POST":"PUT",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({...form,...(maternity?{sexe:"Non renseigné"}:{}),date_retour:form.date_retour||null,...(absence?{date_fin_prevue:form.date_fin_prevue||null}:{})})});
      if(response.status===401){onLogout();return;}
      if(!response.ok){const data=await response.json().catch(()=>({}));throw Error(typeof data.detail==="string"?data.detail:"Vérifiez les champs et les dates.");}
      const record=await response.json();
      setRows(prev=>[record,...prev.filter(r=>r.id!==record.id)].sort((a,b)=>b.date_debut.localeCompare(a.date_debut)||b.id-a.id));
      setForm(empty);setEditing(null);setFormOpen(false);setNotice("Dossier enregistré.");
    }catch(e){setError(e.message);}finally{setSaving(false);}
  }
  function edit(r){setViewing(null);setFormOpen(true);setEditing(r.id);setForm(Object.fromEntries(Object.keys(empty).map(k=>[k,r[k]??""])));setNotice("");}
  return <main className="hosp-page">
    <header><p className="hosp-eyebrow">SANTÉ &amp; BIEN-ÊTRE · RH</p><h1>{title}</h1><p>Suivi confidentiel des absences et des reprises.</p></header>
    {error&&<p className="hosp-error" role="alert">{error}</p>}{notice&&<p role="status" className="hosp-notice">{notice}</p>}
    <div className="hosp-actions"><button type="button" onClick={()=>{setForm(empty);setEditing(null);setViewing(null);setFormOpen(true);}}>+ Nouveau dossier</button></div>
    {formOpen&&<section className="hosp-card"><h2>{editing===null?"Nouvel enregistrement":"Modifier un enregistrement"}</h2><form className="hosp-form" onSubmit={save}>
      {visibleFields.map(([key,label])=><label key={key}>{label}<input type={key.startsWith("date_")?"date":"text"} required={!["date_retour","date_fin_prevue"].includes(key)} min={["date_retour","date_fin_prevue"].includes(key)?form.date_debut||undefined:undefined} maxLength={key==="matricule"?50:key==="nom_prenoms"?255:150} value={form[key]} onChange={e=>setForm(f=>({...f,[key]:e.target.value}))}/></label>)}
      {!maternity&&<label>Sexe<select required value={form.sexe} onChange={e=>setForm(f=>({...f,sexe:e.target.value}))}><option value="">Sélectionner</option><option>Féminin</option><option>Masculin</option><option>Non renseigné</option></select></label>}
      <label className="hosp-wide">{absence?"Motif administratif (facultatif)":"Motif d’hospitalisation"}<textarea required={!absence} maxLength={2000} rows={3} value={form.motif} onChange={e=>setForm(f=>({...f,motif:e.target.value}))}/><small>Limiter les informations médicales au strict nécessaire.</small></label>
      {absence&&<><label>Justificatif<select value={form.justificatif} onChange={e=>setForm(f=>({...f,justificatif:e.target.value}))}>{["En attente","Reçu","Non requis"].map(x=><option key={x}>{x}</option>)}</select></label><label>Prolongation<select value={form.prolongation} onChange={e=>setForm(f=>({...f,prolongation:e.target.value}))}><option>Non</option><option>Oui</option></select></label><label className="hosp-wide">Observation RH<textarea maxLength={2000} value={form.observation} onChange={e=>setForm(f=>({...f,observation:e.target.value}))}/></label></>}
      <div className="hosp-wide hosp-actions"><button disabled={saving} type="submit">{saving?"Enregistrement…":"Enregistrer"}</button><button type="button" className="hosp-secondary" onClick={()=>{setEditing(null);setForm(empty);setFormOpen(false);}}>Annuler</button></div>
    </form></section>}
    <section className="hosp-card"><h2>Tableau de bord</h2><div className="hosp-filters"><label>Recherche<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Matricule, nom, fonction"/></label><label>Mois de début<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label><label>Rattachement<select value={department} onChange={e=>setDepartment(e.target.value)}><option value="">Tous</option>{[...new Set(rows.map(r=>r.rattachement))].sort().map(d=><option key={d}>{d}</option>)}</select></label></div></section>
    <div className="hosp-kpis">{[["Total dossiers",filtered.length],["En cours",active],["Retours enregistrés",returned],["Jours écoulés cumulés",totalDays],...(absence?[["Justificatifs en attente",filtered.filter(r=>r.justificatif==="En attente").length],["Reprises à confirmer",filtered.filter(r=>!r.date_retour&&r.date_fin_prevue&&r.date_fin_prevue<t).length],["À venir",filtered.filter(r=>r.date_debut>t).length],["Prolongations",filtered.filter(r=>r.prolongation==="Oui").length]]:[])].map(([label,n])=><section className="hosp-card" key={label}><span>{label}</span><strong>{loading?"…":n}</strong></section>)}</div>
    <div className="hosp-charts"><Breakdown title="Par rattachement" rows={filtered} field="rattachement"/>{!maternity&&<Breakdown title="Par sexe" rows={filtered} field="sexe"/>}</div>
    <section className="hosp-card"><h2>Historique des dossiers</h2><div className="hosp-table"><table><thead><tr>{["Matricule","Nom et prénoms","Fonction",...(!maternity?["Sexe"]:[]),"Rattachement","Début",...(absence?["Fin prévue","Justificatif","Prolongation"]:[]),"Retour","Motif","Statut","Action"].map(x=><th key={x} className={x==="Action"?"hosp-action-cell":undefined}>{x==="Action"?"Actions":x}</th>)}</tr></thead><tbody>{filtered.map(r=><tr key={r.id}>{["matricule","nom_prenoms","fonction",...(!maternity?["sexe"]:[]),"rattachement","date_debut",...(absence?["date_fin_prevue","justificatif","prolongation"]:[]),"date_retour","motif"].map(k=><td key={k} className={`hosp-col-${k}`}><span className="hosp-cell-text" title={String(r[k]||"—")}>{r[k]||"—"}</span></td>)}<td>{r.date_debut>t?"À venir":ongoing(r,t)?"En cours":"Retour"}</td><td className="hosp-action-cell"><div className="hosp-row-actions"><button type="button" className="hosp-icon-button" title="Voir le dossier" aria-label="Voir le dossier" onClick={()=>setViewing(r)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button><button type="button" className="hosp-icon-button" title="Modifier le dossier" aria-label="Modifier le dossier" onClick={()=>{edit(r);requestAnimationFrame(()=>document.querySelector(".hosp-form")?.scrollIntoView({block:"start",behavior:"smooth"}));}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15Z"/></svg></button></div></td></tr>)}</tbody></table>{!filtered.length&&<p>{loading?"Chargement…":"Aucun enregistrement."}</p>}</div></section>
    {viewing&&<section className="hosp-card" role="dialog" aria-label="Détails du dossier" style={{position:"fixed",inset:"8% 12%",zIndex:100,overflow:"auto",boxShadow:"0 0 0 100vmax #0007"}}><h2>Détails du dossier</h2><dl className="hosp-form">{[...visibleFields,...(!maternity?[["sexe","Sexe"]]:[]),["motif","Motif"],...(absence?[["justificatif","Justificatif"],["prolongation","Prolongation"],["observation","Observation RH"]]:[])].map(([k,label])=><div key={k}><dt><strong>{label}</strong></dt><dd style={{margin:"4px 0 12px",whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{viewing[k]||"Non renseigné"}</dd></div>)}</dl><div className="hosp-actions"><button onClick={()=>{edit(viewing);requestAnimationFrame(()=>document.querySelector(".hosp-form")?.scrollIntoView({block:"start"}));}}>Modifier</button><button className="hosp-secondary" onClick={()=>setViewing(null)}>Fermer</button></div></section>}
  </main>;
}
