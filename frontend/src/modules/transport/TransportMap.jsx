import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "../../shared/Icon.jsx";

import GeoMap, { hasCoordinates } from "./GeoMap.jsx";
import TransportSearchBox from "./TransportSearchBox.jsx";
import { normalizeTransport as normalize, findTransportCars, matchingStops } from "./transportSearch.js";

function ExpandIcon({ expanded }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round">
    {expanded ? <path d="M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5"/> : <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>}
  </svg>;
}

function RoutePlan({ car, stops, selectedStop, onSelectStop }) {
  if (!car || stops.length === 0) {
    return <div className="tr-plan-empty"><Icon name="pin" size={36}/><h3>Aucun arrêt à afficher</h3><p>Choisissez un car avec un itinéraire renseigné.</p></div>;
  }
  return <div className="tr-plan">
    <header className="tr-plan-head">
      <span className="tr-car-symbol"><Icon name="transport" size={26}/></span>
      <div><h3>{car.code}</h3><p>{stops.length} arrêt{stops.length > 1 ? "s" : ""} par ordre de passage</p></div>
    </header>
    <ol className="tr-plan-stops">
      {stops.map((stop, index) => (
        <li key={stop.id} className={stop.id === selectedStop ? "is-selected" : ""}>
          <button type="button" onClick={() => onSelectStop(stop.id)} aria-pressed={stop.id === selectedStop}>
            <span className="tr-plan-marker">{stop.position}</span>
            <span className="tr-plan-stop-text">
              {(index === 0 || index === stops.length - 1) && <small>{index === 0 && index === stops.length - 1 ? "Arrêt unique" : index === 0 ? "Premier arrêt" : "Dernier arrêt"}</small>}
              <strong>{stop.nom}</strong>
            </span>
          </button>
        </li>
      ))}
    </ol>
    <p className="tr-plan-caption">Schéma non géographique : les arrêts sont représentés dans l’ordre enregistré, sans indication de distance ou de durée.</p>
  </div>;
}

export default function TransportMap({ cars, car, onSelectCar, onEditStop, routeSearch, initialFocus=false }) {
  const [expanded, setExpanded] = useState(false);
  const [view, setView] = useState("map");
  const search = routeSearch.query;
  const [showAll, setShowAll] = useState(false);
  const [focusedRevision, setFocusedRevision] = useState(initialFocus?routeSearch.revision:-1);
  const [selectedStop, setSelectedStop] = useState(null);
  const expandRef = useRef(null);
  const shellRef = useRef(null);
  const searching = Boolean(normalize(search));
  const matches = useMemo(()=>findTransportCars(cars,search),[cars,search]);
  const activeCar = searching ? matches.find(c=>c.id===car?.id) || matches[0] : car;
  const stops = useMemo(() => [...(activeCar?.trajets || [])].sort((a,b) => a.position - b.position), [activeCar]);
  const currentStop = stops.find(t => t.id === selectedStop);
  const showingAll = searching ? focusedRevision!==routeSearch.revision : showAll;
  const shownCars = useMemo(()=>showingAll ? matches : activeCar ? [activeCar] : [],[showingAll,matches,activeCar]);
  const matchedStopIds = new Set(matchingStops(activeCar || {},search).map(t=>t.id));
  const missingCount = stops.filter(t=>!hasCoordinates(t)).length;
  const selectCar = id => {
    onSelectCar(id);
    setSelectedStop(null);
    setView("map");
    setShowAll(false);
    setFocusedRevision(routeSearch.revision);
  };
  const selectStop = id => {
    setSelectedStop(id);
  };

  useEffect(() => {
    if (!expanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    expandRef.current?.focus();
    const keydown = e => {
      if (e.key === "Escape") {
        e.preventDefault();
        setExpanded(false);
        expandRef.current?.focus();
      }
      if (e.key === "Tab" && shellRef.current) {
        const focusable = [...shellRef.current.querySelectorAll("button:not([disabled]),input:not([disabled]),iframe,[tabindex='0']")].filter(el => el.getClientRects().length > 0);
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
        if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", keydown);
    };
  }, [expanded]);

  return (
    <section ref={shellRef} className={`tr-map-shell${expanded ? " is-expanded" : ""}`}
      role={expanded ? "dialog" : "region"} aria-modal={expanded ? true : undefined} aria-labelledby="tr-map-title">
      <header className="tr-map-toolbar">
        <div className="tr-map-heading">
          <span className="tr-car-symbol"><Icon name="pin" size={24}/></span>
          <div><h2 id="tr-map-title">Carte et itinéraires</h2><p>{routeSearch.pending ? "Recherche en cours…" : searching ? matches.length+" car(s) correspondant(s)" : activeCar ? activeCar.code + " · " + stops.length + " arrêt(s)" : "Choisissez un car"}</p></div>
        </div>
        <div className="tr-map-controls">
          <div className="tr-view-switch" role="group" aria-label="Vue de trajet">
            <button type="button" aria-pressed={view==="map"} onClick={()=>setView("map")}>Carte interactive</button>
            <button type="button" aria-pressed={view==="plan"} onClick={()=>setView("plan")}>Plan du car</button>
          </div>
          <button ref={expandRef} className="tr-primary tr-expand-btn" type="button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}><ExpandIcon expanded={expanded}/>{expanded?"Réduire la vue":"Agrandir la vue"}</button>
        </div>
      </header>
      <div className="tr-map-workspace">
        <div className="tr-map-main">
          <div className="tr-map-content" hidden={view !== "map"} aria-busy={routeSearch.pending}>
            <GeoMap cars={shownCars} selectedStop={currentStop} onSelectStop={(carId,stopId)=>{onSelectCar(carId);setSelectedStop(stopId);}}/>
            {routeSearch.pending&&<div className="tr-map-search-status" role="status">Recherche des itinéraires…</div>}
            <button type="button" className="tr-map-all" aria-pressed={showingAll} disabled={!matches.length||routeSearch.pending} onClick={()=>{if(searching)setFocusedRevision(showingAll?routeSearch.revision:-1);else setShowAll(v=>!v);setSelectedStop(null);}}>{searching?(showingAll?"Car sélectionné":"Tous les résultats"):(showAll?"Car sélectionné":"Tous les cars")}</button>
          </div>
          <div className="tr-map-content tr-plan-content" hidden={view !== "plan"}>
            <RoutePlan car={activeCar} stops={stops} selectedStop={currentStop?.id} onSelectStop={selectStop}/>
          </div>
          <footer className="tr-map-bottom">
            {view==="map" ? <><span><b>{searching ? (showingAll ? matches.length+" car(s) trouvé(s)" : activeCar?.code || "Aucun car") : showAll ? "Tous les cars" : activeCar?.code || "Carte interactive"}</b> · {shownCars.some(c=>c.trace?.length>1) ? "Tracé GPS importé et arrêts géolocalisés" : "Aucun tracé GPS importé pour cette sélection"}</span>{activeCar && <button type="button" onClick={()=>setView("plan")}>Voir le plan de {activeCar.code}</button>}</> :
              <><span><b>{activeCar?.code || "Plan du car"}</b>{currentStop ? " · Arrêt sélectionné : " + currentStop.nom : ""}</span><button type="button" onClick={()=>setView("map")}>Retour à la carte</button></>}
          </footer>
        </div>
        <aside className="tr-map-sidebar" aria-label="Sélection du car et arrêts">
          <div className="tr-map-side-section">
            <div className="tr-map-side-title"><h3>{searching?"Cars correspondants":"Sélectionner un car"}</h3><span aria-live="polite">{routeSearch.pending?"…":matches.length}</span></div>
            <TransportSearchBox search={routeSearch} compact label="Rechercher un car ou un quartier" placeholder="Car ou quartier…" onInteract={()=>{setFocusedRevision(-1);setSelectedStop(null);setView("map");setShowAll(true);}}/>
            <div className="tr-map-car-selector" aria-busy={routeSearch.pending}>
              {matches.map(c => <button key={c.id} type="button" aria-pressed={c.id===activeCar?.id} className={c.id===activeCar?.id?"is-selected":""} onClick={()=>selectCar(c.id)}><Icon name="transport" size={18}/><span><strong>{c.code}</strong><small>{searching && matchingStops(c,search).length ? matchingStops(c,search).map(t=>t.nom).join(" · ") : c.trajets.length+" arrêt(s)"}</small></span>{c.id===activeCar?.id&&<Icon name="check" size={15}/>}</button>)}
              {!matches.length && <p className="tr-map-no-result">{routeSearch.pending?"Recherche en cours…":"Aucun car correspondant."}</p>}
            </div>
          </div>
          <div className="tr-map-side-section tr-map-route-section">
            <div className="tr-map-side-title"><h3>{activeCar?.code || "Itinéraire"}</h3><span>{stops.length} arrêts</span></div>
            {!!stops.length && <div className="tr-route-endpoints"><div><small>Premier arrêt</small><b>{stops[0].nom}</b></div><div><small>Dernier arrêt</small><b>{stops[stops.length-1].nom}</b></div></div>}
            {missingCount>0 && <p className="tr-coordinate-warning">{missingCount} arrêt(s) sans coordonnées. {onEditStop?"Cliquez sur Modifier pour les positionner.":""}</p>}
            <ol className="tr-map-stop-list">
              {stops.map(t=><li key={t.id}><button type="button" aria-pressed={t.id===currentStop?.id} className={t.id===currentStop?.id?"is-selected":matchedStopIds.has(t.id)?"tr-search-match":""} onClick={()=>{selectStop(t.id);if(activeCar)onSelectCar(activeCar.id);setFocusedRevision(routeSearch.revision);setShowAll(false);setView(hasCoordinates(t)?"map":"plan");}}><span className="tr-stop-num">{t.position}</span><span>{t.nom}{!hasCoordinates(t)&&<small className="tr-stop-coordinates">À localiser</small>}</span></button>{onEditStop&&<button type="button" className="tr-edit-coordinate" onClick={()=>{setExpanded(false);onEditStop(activeCar,t);}} aria-label={"Modifier les coordonnées de "+t.nom}>Modifier</button>}</li>)}
            </ol>
            {!stops.length && <p className="tr-map-no-result">Aucun arrêt enregistré.</p>}
          </div>
        </aside>
      </div>
    </section>
  );
}

