import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const DEFAULT_CENTER = [-18.8992,47.51215];
const COLORS = ["#087b78","#2563eb","#b45309","#9333ea","#db2777","#15803d","#b91c1c","#0369a1","#6366f1","#a16207"];
export function hasCoordinates(stop) {
  return stop?.latitude != null && stop?.longitude != null && stop.latitude !== "" && stop.longitude !== "" &&
    Number.isFinite(Number(stop.latitude)) && Number.isFinite(Number(stop.longitude)) &&
    Math.abs(Number(stop.latitude)) <= 90 && Math.abs(Number(stop.longitude)) <= 180;
}
function colorFor(code) {
  let hash = 0;
  for (const letter of code) hash = (hash*31+letter.charCodeAt(0))>>>0;
  return COLORS[hash % COLORS.length];
}
function popupText(car, stop) {
  const div = document.createElement("div");
  const title = document.createElement("strong");
  title.textContent = car.code;
  div.append(title);
  if (stop) {
    const p = document.createElement("div");
    p.textContent = stop.position + ". " + stop.nom;
    div.append(p);
  }
  return div;
}
export default function GeoMap({ cars, selectedStop, onSelectStop, picker, onPick }) {
  const host = useRef(null);
  const mapRef = useRef(null);
  const layers = useRef(null);
  const pickLayer = useRef(null);
  const pendingFit = useRef(null);
  const callbacks = useRef({onSelectStop,onPick});
  useEffect(()=>{callbacks.current={onSelectStop,onPick};},[onSelectStop,onPick]);
  const picking = picker != null;
  useEffect(()=>{
    const map = L.map(host.current,{scrollWheelZoom:true}).setView(DEFAULT_CENTER,12);
    mapRef.current = map;
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
      maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'
    }).addTo(map);
    layers.current = L.layerGroup().addTo(map);
    pickLayer.current = L.layerGroup().addTo(map);
    if(picking) map.on("click",e=>callbacks.current.onPick?.(e.latlng.lat,e.latlng.lng));
    const observer = new ResizeObserver(()=>{
      if(!host.current?.clientWidth || !host.current?.clientHeight)return;
      map.invalidateSize({pan:false});
      if(pendingFit.current){
        const bounds=pendingFit.current;
        pendingFit.current=null;
        if(bounds.isValid())map.fitBounds(bounds,{padding:[30,30],maxZoom:15,animate:false});
        else map.setView(DEFAULT_CENTER,12,{animate:false});
      }
    });
    observer.observe(host.current);
    return ()=>{observer.disconnect();map.remove();mapRef.current=null;};
  },[picking]);
  useEffect(()=>{
    const map=mapRef.current, layer=layers.current;
    if(!map || !layer)return;
    layer.clearLayers();
    const bounds=L.latLngBounds([]);
    for(const car of cars){
      const color=colorFor(car.code);
      const trace=Array.isArray(car.trace)?car.trace:[];
      if(trace.length>1){
        const line=L.polyline(trace,{color,weight:5,opacity:.85}).addTo(layer);
        line.bindTooltip(()=>popupText(car));
        bounds.extend(line.getBounds());
      }
      for(const stop of car.trajets || []){
        if(!hasCoordinates(stop))continue;
        const point=[Number(stop.latitude),Number(stop.longitude)];
        const marker=L.marker(point,{icon:L.divIcon({className:"tr-map-marker",html:'<span style="background:'+color+'">'+Number(stop.position)+'</span>',iconSize:[28,28],iconAnchor:[14,14]})}).addTo(layer);
        marker.bindPopup(()=>popupText(car,stop));
        marker.on("click",()=>callbacks.current.onSelectStop?.(car.id,stop.id));
        bounds.extend(point);
      }
    }
    if(!host.current?.clientWidth || !host.current?.clientHeight){pendingFit.current=bounds;return;}
    map.invalidateSize({pan:false});
    pendingFit.current=null;
    if(bounds.isValid())map.fitBounds(bounds,{padding:[30,30],maxZoom:15,animate:false});
    else map.setView(DEFAULT_CENTER,12,{animate:false});
  },[cars]);
  useEffect(()=>{
    const map=mapRef.current;
    if(map && hasCoordinates(selectedStop))map.setView([Number(selectedStop.latitude),Number(selectedStop.longitude)],Math.max(map.getZoom(),16));
  },[selectedStop]);
  const lat=picker?.latitude,lon=picker?.longitude;
  useEffect(()=>{
    const map=mapRef.current, layer=pickLayer.current;
    if(!map || !layer)return;
    layer.clearLayers();
    if(hasCoordinates({latitude:lat,longitude:lon})){
      const point=[Number(lat),Number(lon)];
      L.circleMarker(point,{radius:9,color:"#fff",weight:3,fillColor:"#087b78",fillOpacity:1}).addTo(layer);
      if(!map.getBounds().contains(point))map.panTo(point);
    }
  },[lat,lon,cars]);
  return <div ref={host} className={"tr-leaflet-map"+(picking?" is-picker":"")} aria-label={picking?"Carte de positionnement de l’arrêt":"Carte interactive des trajets"}/>;
}
