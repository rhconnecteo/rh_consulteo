export const EMPTY = { matricule:"", nom_prenoms:"", fonction:"", sexe:"", rattachement:"", date_debut:"", date_retour:"", motif:"" };
export const fields = [["matricule","Matricule"],["nom_prenoms","Nom et prénoms"],["fonction","Fonction"],["rattachement","Rattachement"],["date_debut","Date de début"],["date_retour","Date de fin / retour (facultative)"]];
export const today = () => new Intl.DateTimeFormat("en-CA",{timeZone:"Indian/Antananarivo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
export const ongoing = (r,t) => r.date_debut <= t && (!r.date_retour || r.date_retour > t);
export const days = (r,t) => Math.max(0, Math.round((Date.parse(r.date_retour && r.date_retour < t ? r.date_retour : t)-Date.parse(r.date_debut))/86400000));
