import { useEffect, useRef, useState, useTransition } from "react";
import Icon from "../../shared/Icon.jsx";

// One search state for both catalogue and map. Debounced typing and explicit
// submit share the same latest-wins scheduler.
export function useTransportSearch() {
  const [draft,setDraft] = useState("");
  const [query,setQuery] = useState("");
  const [revision,setRevision] = useState(0);
  const [waiting,setWaiting] = useState(false);
  const [transitioning,startTransition] = useTransition();
  const timer = useRef(null);
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  const schedule = (value,delay) => {
    clearTimeout(timer.current);
    setDraft(value);
    setWaiting(true);
    timer.current=setTimeout(()=>{
      startTransition(()=>{
        setQuery(value);
        setRevision(n=>n+1);
        setWaiting(false);
      });
    },delay);
  };
  return {draft,query,revision,pending:waiting||transitioning,
    change:value=>schedule(value,260),
    submit:()=>schedule(draft,100),
    clear:()=>schedule("",100)};
}
export function SearchSpinner() {
  return <span className="tr-search-spinner" aria-hidden="true"/>;
}
export default function TransportSearchBox({search,placeholder,label,onInteract,compact=false}) {
  return <form className={"tr-search-form"+(compact?" is-compact":"")} role="search"
    aria-label={label} aria-busy={search.pending} onSubmit={e=>{e.preventDefault();onInteract?.();search.submit();}}>
    <div className="tr-search-field">
      <Icon name="search" size={17}/>
      <input type="search" aria-label={label} placeholder={placeholder} value={search.draft}
        onChange={e=>{onInteract?.();search.change(e.target.value);}}/>
      {search.draft && <button type="button" className="tr-search-clear" aria-label="Effacer la recherche"
        onClick={()=>{onInteract?.();search.clear();}}><Icon name="close" size={15}/></button>}
    </div>
    <button className="tr-primary tr-search-submit" type="submit" disabled={search.pending}>
      {search.pending?<><SearchSpinner/>Recherche…</>:<><Icon name="search" size={16}/>Rechercher</>}
    </button>
  </form>;
}
