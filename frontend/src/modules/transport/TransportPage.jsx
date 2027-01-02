import { useCallback, useEffect, useMemo, useState } from "react";
import Icon from "../../shared/Icon.jsx";
import TransportMap from "./TransportMap.jsx";
import GeoMap from "./GeoMap.jsx";
import TransportSearchBox, { useTransportSearch, SearchSpinner } from "./TransportSearchBox.jsx";
import { findTransportCars, matchingStops } from "./transportSearch.js";
import "./transport.css";

const PAGE_SIZE = 10;
const EMPTY_CAR = { code: "", immatriculation: "", capacite: "" };
const EMPTY_TRAJET = { nom: "", position: "", latitude: "", longitude: "" };
const clean = (v) => String(v || "").trim();
const fold = (v) => clean(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function TransportPage({ token, role, onLogout }) {
  const manage = role === "rh";
  const [cars, setCars] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [tab, setTab] = useState("carte");
  const [selectedCar, setSelectedCar] = useState(null);
  const routeSearch = useTransportSearch();
  const assignmentSearch = useTransportSearch();
  const query = routeSearch.query;
  const personQuery = assignmentSearch.query;
  const [focusOnOpen,setFocusOnOpen] = useState(false);
  const [verifying,setVerifying] = useState(false);
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null);
  const [carForm, setCarForm] = useState(EMPTY_CAR);
  const [stopForm, setStopForm] = useState(EMPTY_TRAJET);
  const [assignmentForm, setAssignmentForm] = useState({ matricule: "", carId: "", trajet_id: "" });
  const [profile, setProfile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const request = useCallback(async (path, method = "GET", body) => {
    const res = await fetch("/transport/" + path, {
      method,
      headers: { Authorization: "Bearer " + token, ...(body ? {"Content-Type": "application/json"} : {}) },
      ...(body ? {body: JSON.stringify(body)} : {}),
      cache: "no-store",
    });
    if (res.status === 401) onLogout();
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) throw new Error(typeof data?.detail === "string" ? data.detail : "Impossible de charger le transport. Vérifiez le serveur.");
    return data;
  }, [token, onLogout]);

  const load = useCallback(async () => {
    const [catalogue, rows] = await Promise.all([request("catalogue"), request("affectations")]);
    if (!Array.isArray(catalogue.cars) || !Array.isArray(rows)) throw new Error("Réponse Transport invalide.");
    setCars(catalogue.cars);
    setAssignments(rows);
  }, [request]);

  useEffect(() => {
    setLoading(true);
    load().catch(e => setError(e.message)).finally(() => setLoading(false));
  }, [load]);

  const car = cars.find(c => c.id === selectedCar) || cars[0];
  const stopCount = cars.reduce((n,c) => n + c.trajets.length, 0);
  const filteredCars = useMemo(() => findTransportCars(cars,query), [cars, query]);
  const people = useMemo(() => assignments.filter(a => fold([a.matricule,a.nom_prenoms,a.car,a.trajet].join(" ")).includes(fold(personQuery))), [assignments, personQuery]);
  const totalPages = Math.max(1, Math.ceil(people.length / PAGE_SIZE));
  const currentPage = Math.min(page,totalPages);
  const modalCars = useMemo(()=>cars.filter(c=>c.id===modal?.carId),[cars,modal?.carId]);
  const assignmentCar = cars.find(c => String(c.id) === assignmentForm.carId);

  function openCar(c) {
    setCarForm(c ? {code:c.code,immatriculation:c.immatriculation || "",capacite:c.capacite ?? ""} : EMPTY_CAR);
    setModal({ type:"car", id:c?.id });
    setError("");
  }
  function openStop(c,t) {
    setStopForm(t ? {nom:t.nom,position:t.position,latitude:t.latitude ?? "",longitude:t.longitude ?? ""} : EMPTY_TRAJET);
    setModal({ type:"stop", carId:c.id, id:t?.id });
    setError("");
  }
  function openAssignment(a) {
    setAssignmentForm(a ? {matricule:a.matricule,carId:String(a.car_id),trajet_id:String(a.trajet_id)} : {matricule:"",carId:car ? String(car.id) : "",trajet_id:""});
    setProfile(a ? { matricule:a.matricule, nom_prenoms:a.nom_prenoms } : null);
    setError("");
    setModal({ type:"assignment", existing: Boolean(a) });
  }
  function confirmDelete(path,label) {
    setError("");
    setModal({type:"delete",path,label});
  }
  async function mutate(path,method,body,message) {
    if (!manage || busy) return;
    setBusy(true);setError("");setNotice("");
    try {
      await request(path,method,body);
      setModal(null);
      setNotice(message);
      await load();
    } catch(e) {setError(e.message);}
    finally {setBusy(false);}
  }
  async function verifyEmployee() {
    if (!clean(assignmentForm.matricule) || busy) return;
    setBusy(true);setVerifying(true);setError("");setProfile(null);
    try {setProfile(await request("collaborateurs/" + encodeURIComponent(clean(assignmentForm.matricule))));}
    catch(e){setError(e.message);}
    finally{setBusy(false);setVerifying(false);}
  }
  function submit(event) {
    event.preventDefault();
    if (modal.type === "car") {
      const body = {code:carForm.code,immatriculation:clean(carForm.immatriculation)||null,capacite:carForm.capacite === "" ? null : Number(carForm.capacite)};
      void mutate(modal.id ? "cars/"+modal.id : "cars", modal.id ? "PUT" : "POST", body,"Car enregistré.");
    } else if (modal.type === "stop") {
      if (stopForm.latitude === "" || stopForm.longitude === "" || !Number.isFinite(Number(stopForm.latitude)) || !Number.isFinite(Number(stopForm.longitude)) || Math.abs(Number(stopForm.latitude)) > 90 || Math.abs(Number(stopForm.longitude)) > 180) {
        setError("Renseignez une latitude et une longitude valides."); return;
      }
      const body={nom:stopForm.nom,position:stopForm.position === "" ? null : Number(stopForm.position),latitude:Number(stopForm.latitude),longitude:Number(stopForm.longitude)};
      void mutate(modal.id ? "trajets/"+modal.id : "cars/"+modal.carId+"/trajets",modal.id?"PUT":"POST",body,"Trajet enregistré.");
    } else if (modal.type === "assignment") {
      void mutate("affectations","PUT",{matricule:assignmentForm.matricule,trajet_id:Number(assignmentForm.trajet_id)},"Affectation enregistrée.");
    } else if (modal.type === "delete") void mutate(modal.path,"DELETE",undefined,"Suppression effectuée.");
  }
  const tabItems=[["carte","Carte et itinéraires"],["cars","Cars et trajets"],["affectations",manage?"Affectations":"Mon transport"]];

  return <main className="tr-page">
    <header className="tr-header">
      <div className="tr-header-title"><span className="tr-symbol"><Icon name="transport" size={29}/></span><div><h1>Transport</h1><p>{manage?"Cars, itinéraires et affectations des collaborateurs":"Consultez et recherchez tous les cars et trajets · Lecture seule"}</p></div></div>
      {manage && <button className="tr-primary" onClick={()=>openAssignment()}>+ Affecter un collaborateur</button>}
    </header>
    <div className="tr-stats">
      <div><span>Cars</span><strong>{cars.length}</strong><Icon name="transport" size={23}/></div>
      <div><span>Arrêts / trajets</span><strong>{stopCount}</strong><Icon name="pin" size={23}/></div>
      <div><span>{manage?"Collaborateurs affectés":"Mon affectation"}</span><strong>{manage?assignments.length:assignments[0]?.car || "Non affecté"}</strong><Icon name="management" size={23}/></div>
    </div>
    <nav className="tr-tabs" aria-label="Transport">{tabItems.map(([id,label])=><button key={id} aria-current={tab===id?"page":undefined} className={tab===id?"active":""} onClick={()=>{setFocusOnOpen(false);setTab(id);setError("");}}>{label}</button>)}</nav>
    {notice && <div role="status" className="tr-notice">{notice}</div>}
    {!modal && error && <div role="alert" className="tr-error">{error} <button onClick={()=>{setError("");load().catch(e=>setError(e.message));}}>Réessayer</button></div>}
    {loading ? <div className="tr-panel tr-empty">Chargement du transport…</div> : <>
    {tab==="carte" && <TransportMap cars={cars} car={car} routeSearch={routeSearch} initialFocus={focusOnOpen} onSelectCar={setSelectedCar} onEditStop={manage ? openStop : undefined} />}
    {tab==="cars" && <section className="tr-panel">
      <div className="tr-panel-head"><div><h2>Catalogue des cars</h2><p>Consultez les arrêts dans leur ordre de passage.</p></div>{manage&&<button className="tr-primary" onClick={()=>openCar(null)}>+ Nouveau car</button>}</div>
      <TransportSearchBox search={routeSearch} label="Rechercher un car ou un trajet" placeholder="Rechercher un car, arrêt ou quartier…"/>
      <p role="status" className="tr-search-count">{routeSearch.pending?"Recherche en cours…":filteredCars.length+" car(s) "+(query.trim()?"correspondant(s)":"disponible(s)")}</p>
      <div className="tr-cars-grid">
        {filteredCars.map(c=><article key={c.id} className="tr-car">
          <div className="tr-car-head"><span className="tr-car-symbol"><Icon name="transport" size={24}/></span><div><h3>{c.code}</h3><small>{c.trajets.length} arrêt(s){c.immatriculation?" · "+c.immatriculation:""}{c.capacite?" · "+c.capacite+" places":""}</small></div></div>
          <ol className="tr-timeline">{c.trajets.map(t=><li key={t.id} className={matchingStops(c,query).some(m=>m.id===t.id)?"tr-search-match":""}><span>{t.position}</span><div>{t.nom}<small className="tr-stop-coordinates">{t.latitude == null || t.longitude == null ? "Coordonnées à renseigner" : Number(t.latitude).toFixed(6)+", "+Number(t.longitude).toFixed(6)}</small></div>{manage&&<div className="tr-row-actions"><button aria-label={"Modifier "+t.nom} onClick={()=>openStop(c,t)}>Modifier</button><button className="tr-danger-text" aria-label={"Supprimer "+t.nom} onClick={()=>confirmDelete("trajets/"+t.id,t.nom)}>Suppr.</button></div>}</li>)}</ol>
          {!c.trajets.length&&<p className="tr-empty">Aucun trajet.</p>}
          <div className="tr-car-view"><button type="button" onClick={()=>{setSelectedCar(c.id);setFocusOnOpen(true);setTab("carte");}}>Voir le trajet <span aria-hidden="true">→</span></button></div>
          {manage&&<div className="tr-car-actions"><button className="tr-primary" onClick={()=>openStop(c,null)}>+ Trajet</button><button onClick={()=>openCar(c)}>Modifier</button><button className="tr-danger-text" onClick={()=>confirmDelete("cars/"+c.id,c.code)}>Supprimer</button></div>}
        </article>)}
      </div>
      {!filteredCars.length && <p className="tr-empty">Aucun car correspondant.</p>}
    </section>}
    {tab==="affectations" && <section className="tr-panel">
      <div className="tr-panel-head"><div><h2>{manage?"Affectations des collaborateurs":"Mon car et mon trajet"}</h2><p>{manage?"Une affectation régulière par matricule.":"Consultez l’affectation associée à votre compte."}</p></div>{manage&&<button className="tr-primary" onClick={()=>openAssignment(null)}>+ Nouvelle affectation</button>}</div>
      {manage&&<TransportSearchBox search={assignmentSearch} label="Rechercher une affectation" placeholder="Matricule, nom, car ou trajet" onInteract={()=>setPage(1)}/>}
      <div className="tr-table-wrap"><table><thead><tr><th>Matricule</th><th>Nom et prénoms</th><th>Car</th><th>Trajet / arrêt</th>{manage&&<th>Actions</th>}</tr></thead><tbody>{people.slice((currentPage-1)*PAGE_SIZE,currentPage*PAGE_SIZE).map(a=><tr key={a.matricule}><td className="tr-matricule">{a.matricule}</td><td>{a.nom_prenoms}</td><td><span className="tr-pill">{a.car}</span></td><td>{a.trajet}</td>{manage&&<td className="tr-row-actions"><button onClick={()=>openAssignment(a)}>Modifier</button><button className="tr-danger-text" onClick={()=>confirmDelete("affectations/"+encodeURIComponent(a.matricule),a.nom_prenoms)}>Supprimer</button></td>}</tr>)}</tbody></table></div>
      {!people.length&&<p className="tr-empty">{manage?"Aucune affectation correspondante.":"Aucune affectation liée à votre compte. Contactez le RH."}</p>}
      {manage&&<div className="tr-pagination"><span>{people.length ? (currentPage-1)*PAGE_SIZE+1 : 0}–{Math.min(currentPage*PAGE_SIZE,people.length)} sur {people.length}</span><button disabled={currentPage<=1} onClick={()=>setPage(currentPage-1)}>Précédent</button><span>{currentPage} / {totalPages}</span><button disabled={currentPage>=totalPages} onClick={()=>setPage(currentPage+1)}>Suivant</button></div>}
    </section>}
    </>}
    {manage && modal && <div className="tr-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)setModal(null);}}><form className="tr-modal" onSubmit={submit} role="dialog" aria-modal="true" aria-label="Gestion du transport">
      <div className="tr-panel-head"><h2>{modal.type==="car"?(modal.id?"Modifier le car":"Ajouter un car"):modal.type==="stop"?(modal.id?"Modifier le trajet":"Ajouter un trajet"):modal.type==="delete"?"Confirmer la suppression":"Affecter un collaborateur"}</h2><button type="button" aria-label="Fermer" disabled={busy} onClick={()=>setModal(null)}><Icon name="close"/></button></div>
      {modal.type==="car"&&<><label>Nom / code du car<input required maxLength={80} value={carForm.code} onChange={e=>setCarForm({...carForm,code:e.target.value})} placeholder="CAR 10"/></label><label>Immatriculation (facultatif)<input maxLength={80} value={carForm.immatriculation} onChange={e=>setCarForm({...carForm,immatriculation:e.target.value})}/></label><label>Nombre de places (facultatif)<input type="number" min="1" max="500" value={carForm.capacite} onChange={e=>setCarForm({...carForm,capacite:e.target.value})}/></label></>}
      {modal.type==="stop"&&<><label>Nom du trajet / arrêt<input required maxLength={255} value={stopForm.nom} onChange={e=>setStopForm({...stopForm,nom:e.target.value})}/></label><label>Position dans le trajet (vide = {modal.id?"inchangée":"à la fin"})<input type="number" min="1" max="10000" value={stopForm.position} onChange={e=>setStopForm({...stopForm,position:e.target.value})}/></label>
        <div className="tr-coordinate-fields"><label>Latitude *<input required type="number" step="any" min="-90" max="90" placeholder="-18.900000" value={stopForm.latitude} onChange={e=>setStopForm({...stopForm,latitude:e.target.value})}/></label><label>Longitude *<input required type="number" step="any" min="-180" max="180" placeholder="47.500000" value={stopForm.longitude} onChange={e=>setStopForm({...stopForm,longitude:e.target.value})}/></label></div>
        <p>Cliquez sur la carte pour positionner précisément l’arrêt, ou saisissez ses coordonnées.</p>
        <div className="tr-coordinate-picker"><GeoMap cars={modalCars} picker={{latitude:stopForm.latitude,longitude:stopForm.longitude}} onPick={(lat,lng)=>setStopForm(prev=>({...prev,latitude:lat.toFixed(7),longitude:lng.toFixed(7)}))}/></div></>}
      {modal.type==="assignment"&&<><label>Matricule<div className="tr-inline"><input required readOnly={modal.existing} maxLength={50} value={assignmentForm.matricule} onChange={e=>{setProfile(null);setAssignmentForm({...assignmentForm,matricule:e.target.value});}} placeholder="CN…"/><button type="button" disabled={busy||!clean(assignmentForm.matricule)} onClick={verifyEmployee}>{verifying?<><SearchSpinner/>Recherche…</>:"Vérifier"}</button></div></label>{profile&&<div className="tr-profile"><Icon name="check"/>{profile.nom_prenoms}</div>}<label>Car<select required value={assignmentForm.carId} onChange={e=>setAssignmentForm({...assignmentForm,carId:e.target.value,trajet_id:""})}><option value="">Choisir…</option>{cars.map(c=><option key={c.id} value={c.id}>{c.code}</option>)}</select></label><label>Trajet / arrêt<select required value={assignmentForm.trajet_id} onChange={e=>setAssignmentForm({...assignmentForm,trajet_id:e.target.value})}><option value="">Choisir…</option>{assignmentCar?.trajets.map(t=><option key={t.id} value={t.id}>{t.position}. {t.nom}</option>)}</select></label></>}
      {modal.type==="delete"&&<p>Supprimer « {modal.label} » ? Les cars et trajets encore utilisés sont protégés.</p>}
      {error&&<div className="tr-error" role="alert">{error}</div>}
      <footer><button type="button" disabled={busy} onClick={()=>setModal(null)}>Annuler</button><button type="submit" disabled={busy||(modal.type==="assignment"&&!profile)} className={modal.type==="delete"?"tr-danger":"tr-primary"}>{busy?(verifying?"Vérification…":"Enregistrement…"):modal.type==="delete"?"Supprimer":"Enregistrer"}</button></footer>
    </form></div>}
  </main>;
}

