import {useEffect,useMemo,useState} from "react";
import "./identity.css";
import Icon from "../../shared/Icon.jsx";

function useIdentity(path,token,onLogout){
 const [data,setData]=useState(null),[error,setError]=useState("");
 useEffect(()=>{let active=true;const c=new AbortController();setData(null);setError("");fetch(path,{headers:{Authorization:"Bearer "+token},cache:"no-store",signal:c.signal}).then(async r=>{if(r.status===401){onLogout();return;}const body=await r.json();if(!r.ok)throw Error(body.detail||"Chargement impossible.");if(active)setData(body)}).catch(e=>{if(active&&e.name!=="AbortError")setError(e.message)});return()=>{active=false;c.abort();}},[path,token,onLogout]);
 return {data,error};
}
const groups=[
 ["Identité",["matricule","matricule_groupe","nom_prenoms","sexe","date_naissance","lieu_naissance","cin","date_cin","numero_cnaps","situation_matrimoniale","nom_conjoint_legitime","date_mariage_civile"]],
 ["Situation professionnelle",["fonction","niveau","statut","statut_en_cours","etat_collaborateur","date_embauche","type_recrutement","direction","rattachement","client","poles","classification","superieur_hierarchique","matricule_superieur","lieu_travail","fonction_precedent1","fonction_precedent2","fonction_precedent3","fonction_precedent4"]],
 ["Coordonnées",["contact_personnel","adresse_actuelle","adresse_mail_perso","mails_connecteo","email_yas","flotte","numero_mvola","numero_ramassage","lieu_ramassage","contact_urgence","contact_urgence_numero"]],
 ["Famille",Array.from({length:6},(_,i)=>i+1).flatMap(i=>["enfant"+i,"date_naissance_enfant"+i,"sexe_enfant"+i])],
 ["Formation et langues",["diplomes_obtenus","domaine_etude","diplomes_obtenus2","domaine_etude2","diplomes_obtenus3","autre_domaine","formation1","formation2","formation3","langues1","niveau_langue1","langues2","niveau_langue2","autres_langues","niveau_langue3","dialecte","niveau_dialecte"]]
];
function title(key){return key.replaceAll("_"," ").replace(/^./,c=>c.toUpperCase());}
export function PersonalSpace({token,onLogout}){
 const {data,error}=useIdentity("/auth/personal-profile",token,onLogout);
 return <main className="identity-page"><header className="identity-hero"><Icon name="documents" size={30}/><div><h1>Mon espace personnel</h1><p>{data?.nom_prenoms||"Mes informations CONNECTEO"}</p></div></header>{error?<p role="alert">{error}</p>:!data?<p>Chargement…</p>:<>{groups.map(([label,fields])=><section className="identity-panel" key={label}><h2>{label}</h2><div className="identity-grid">{fields.filter(k=>Object.hasOwn(data,k)).map(k=><div key={k}><small>{title(k)}</small><strong>{data[k]||"Non renseigné"}</strong></div>)}</div></section>)}</>}</main>;
}
export function TeamSpace({token,onLogout}){
 const {data,error}=useIdentity("/auth/my-team",token,onLogout);
 const [query,setQuery]=useState(""),[page,setPage]=useState(0);
 const rows=useMemo(()=>(data?.collaborateurs||[]).filter(r=>[r.matricule,r.nom_prenoms,r.fonction,r.client].join(" ").toLowerCase().includes(query.toLowerCase())),[data,query]);
 const pages=Math.max(1,Math.ceil(rows.length/10)),index=Math.min(page,pages-1);
 return <main className="identity-page"><header className="identity-hero"><Icon name="management" size={30}/><div><h1>Mon équipe</h1><p>{data?.client||"Mon périmètre hiérarchique"}</p></div></header>{error?<p role="alert">{error}</p>:!data?<p>Chargement…</p>:<section className="identity-panel"><div className="identity-row"><h2>{rows.length} collaborateur(s)</h2><input aria-label="Rechercher dans l’équipe" placeholder="Matricule, nom, fonction…" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/></div><div style={{overflowX:"auto"}}><table><thead><tr>{["Matricule","Nom et prénoms","Fonction","Niveau","Client","Rattachement","Supérieur"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.slice(index*10,index*10+10).map(r=><tr key={r.matricule}>{["matricule","nom_prenoms","fonction","niveau","client","rattachement","superieur_hierarchique"].map(k=><td key={k}>{r[k]||"—"}</td>)}</tr>)}</tbody></table></div><footer className="identity-row"><button disabled={!index} onClick={()=>setPage(index-1)}>Précédent</button><span>{index+1}/{pages}</span><button disabled={index+1>=pages} onClick={()=>setPage(index+1)}>Suivant</button></footer></section>}</main>;
}
export function FirstPassword({token,onSuccess,onLogout}){
 const [value,setValue]=useState(""),[confirm,setConfirm]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 async function submit(e){e.preventDefault();if(value!==confirm){setError("Les mots de passe ne correspondent pas.");return;}setBusy(true);setError("");try{const r=await fetch("/auth/change-password",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({password:value})});const b=await r.json();if(!r.ok)throw Error(typeof b.detail==="string"?b.detail:"Mot de passe invalide.");onSuccess();}catch(e){setError(e.message)}finally{setBusy(false)}}
 return <main className="identity-password"><form className="identity-panel" onSubmit={submit}><Icon name="lock" size={34}/><h1>Choisissez votre mot de passe</h1><p>Première connexion : remplacez le mot de passe provisoire par un mot de passe personnel de 12 caractères minimum.</p><label>Nouveau mot de passe<input type="password" autoComplete="new-password" minLength={12} required value={value} onChange={e=>setValue(e.target.value)}/></label><label>Confirmation<input type="password" autoComplete="new-password" minLength={12} required value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>{error&&<p role="alert">{error}</p>}<button disabled={busy}>{busy?"Enregistrement…":"Enregistrer"}</button><button type="button" onClick={()=>onLogout()}>Se déconnecter</button></form></main>;
}
