// A common search for every Transport view, regardless of the user's role.
export const normalizeTransport = value => String(value ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g," ").trim();

const searchKey = value => normalizeTransport(value).replace(/[^\p{L}\p{N}]/gu,"");

export function matchingStops(car, query) {
  const q = searchKey(query);
  return q ? (car.trajets || []).filter(t => searchKey(t.nom).includes(q)) : [];
}

export function findTransportCars(cars, query) {
  const q = searchKey(query);
  return [...cars].filter(c => !q || searchKey(c.code).includes(q) ||
    searchKey(c.immatriculation).includes(q) || matchingStops(c,q).length > 0)
    .sort((a,b)=>a.code.localeCompare(b.code,"fr",{numeric:true}));
}
