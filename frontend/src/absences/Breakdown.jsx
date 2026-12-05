export default function Breakdown({title,rows,field}) {
  const counts = Object.entries(rows.reduce((a,r)=>{const k=r[field]||"Non renseigné";a[k]=(a[k]||0)+1;return a;},Object.create(null))).sort((a,b)=>b[1]-a[1]);
  return <section className="hosp-card"><h2>{title}</h2>{counts.length===0 && <p>Aucune donnée</p>}{counts.map(([label,n])=><div className="hosp-bar-row" key={label}><span>{label}</span><strong>{n}</strong><div className="hosp-track"><div style={{width:100*n/rows.length+"%"}} /></div></div>)}</section>;
}
