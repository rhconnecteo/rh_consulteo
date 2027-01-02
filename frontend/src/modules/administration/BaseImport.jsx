import {useState} from "react";
import "./base-import.css";

export default function BaseImport({token,onImported,onLogout}){
  const [file,setFile]=useState(null),[sheet,setSheet]=useState(""),[header,setHeader]=useState(1);
  const [preview,setPreview]=useState(null),[busy,setBusy]=useState(""),[error,setError]=useState(""),[done,setDone]=useState(null);
  const [confirmation,setConfirmation]=useState(""),[backup,setBackup]=useState(false);
  const invalidate=()=>{setPreview(null);setDone(null);setError("");setConfirmation("");setBackup(false)};
  async function execute(apply=false){
    if(!file||busy||apply&&(!preview||!backup||confirmation!=="REMPLACER"))return;
    if(file.size>16*1024*1024){setError("Le fichier Excel dépasse réellement 16 Mo.");return;}
    setBusy(apply?"apply":"preview");setError("");setDone(null);
    if(!apply){setPreview(null);setConfirmation("");setBackup(false);}
    try {
      const query=new URLSearchParams({header_row:String(header)});
      if(apply||sheet.trim())query.set("sheet",apply?preview.onglet:sheet.trim());
      if(apply){query.set("expected",preview.fingerprint);query.set("confirmation",confirmation);}
      const r=await fetch("/admin/base-import/"+(apply?"apply":"preview")+"?"+query,{
        method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"},body:file,cache:"no-store"});
      if(r.status===401){onLogout();return;}
      const data=await r.json().catch(()=>null);
      if(!r.ok)throw Error(typeof data?.detail==="string"?data.detail:r.status===413?`Le serveur intermédiaire a refusé ce fichier de ${(file.size/1024/1024).toFixed(2)} Mo (HTTP 413). Vérifiez que Nginx a été reconstruit et que sa limite est de 16 Mo.`:"Import impossible (HTTP "+r.status+").");
      if(apply){setDone(data);setPreview(null);setConfirmation("");setBackup(false);try{await onImported?.()}catch{setError("Import terminé. Actualisez la liste des comptes.");}}
      else setPreview(data);
    }catch(e){setError(e.message||"Impossible de joindre le serveur.");if(apply)setPreview(null);}
    finally{setBusy("");}
  }
  const result=preview||done;
  return <section className="base-import-panel">
    <header className="base-import-heading"><div><h2>Import de la Base collaborateurs</h2><p>Mettre à jour le référentiel PostgreSQL <code>public.base</code> à partir du fichier Excel complet des collaborateurs actifs.</p></div><span>RH uniquement</span></header>
    <div className="base-import-fields">
      <label className="base-import-file">Fichier Excel (.xlsx)<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={!!busy} onChange={e=>{setFile(e.target.files?.[0]||null);invalidate()}}/>{file&&<small>{file.name} · {(file.size/1024/1024).toFixed(2)} Mo</small>}</label>
      <label>Onglet Excel (facultatif)<input placeholder="Premier onglet par défaut" value={sheet} disabled={!!busy} onChange={e=>{setSheet(e.target.value);invalidate()}}/></label>
      <label>Ligne des en-têtes<input type="number" min="1" max="50" value={header} disabled={!!busy} onChange={e=>{setHeader(e.target.value);invalidate()}}/></label>
      <button type="button" disabled={!file||!!busy||Number(header)<1||Number(header)>50} onClick={()=>execute()}>{busy==="preview"?"Analyse en cours…":"Analyser le fichier"}</button>
    </div>
    {error&&<p className="base-import-error" role="alert">{error}</p>}
    {result&&<div className="base-import-result" aria-live="polite">
      <h3>{done?"Base remplacée avec succès":"Aperçu — aucune modification enregistrée"}</h3>
      <p>Onglet : {result.onglet} · {result.colonnes_importees} colonnes importées</p>
      <div className="base-import-counts">{[["Actuellement",result.avant],["Après import",result.apres],["Ajouts",result.ajouts],["Matricules conservés",result.conserves],["Retraits",result.retraits]].map(([label,value])=><div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
      <p>Collaborateurs : {result.roles.collaborateur||0} · Managers : {result.roles.production||0} · Supports : {result.roles.support||0}</p>
      {result.colonnes_ajoutees.length>0&&<p>Colonnes PostgreSQL à ajouter : {result.colonnes_ajoutees.join(", ")}</p>}
      {result.colonnes_hors_excel.length>0&&<details><summary>Colonnes conservées mais mises à NULL ({result.colonnes_hors_excel.length})</summary><p>{result.colonnes_hors_excel.join(", ")}</p></details>}
      {result.avertissements.identifiants_numeriques>0&&<p className="base-import-warning">{result.avertissements.identifiants_numeriques} identifiants numériques Excel sans format de zéros initial : vérifiez les matricules, CIN et numéros de téléphone avant de confirmer.</p>}
      {result.avertissements.dates_depart>0&&<p className="base-import-warning">{result.avertissements.dates_depart} lignes contiennent une date de départ. Toute personne présente dans le fichier est considérée active par Consulteo : vérifiez le fichier.</p>}
      {preview&&<div className="base-import-confirm">
        <strong>Attention : remplacement intégral du référentiel</strong>
        <p>Les personnes absentes de ce fichier seront retirées de la Base et ne pourront plus se connecter avec leur compte individuel. Les champs hors fichier seront vidés. Les UUID des matricules conservés sont préservés.</p>
        <label className="base-import-check"><input type="checkbox" checked={backup} disabled={!!busy} onChange={e=>setBackup(e.target.checked)}/> J'ai sauvegardé PostgreSQL et vérifié les résultats.</label>
        <label>Saisissez REMPLACER pour confirmer<input autoComplete="off" value={confirmation} disabled={!!busy} onChange={e=>setConfirmation(e.target.value)} placeholder="REMPLACER"/></label>
        <button type="button" className="base-import-danger" disabled={!!busy||!backup||confirmation!=="REMPLACER"} onClick={()=>execute(true)}>{busy==="apply"?"Remplacement en cours…":"Remplacer la Base"}</button>
      </div>}
    </div>}
  </section>
}
