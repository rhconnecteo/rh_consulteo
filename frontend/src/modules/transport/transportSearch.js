// A common search for every Transport view, regardless of the user's role.
export const normalizeTransport = value => String(value ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g," ").trim();

export function matchingStops(car, query) {
  const q = normalizeTransport(query);
  return q ? (car.trajets || []).filter(t => normalizeTransport(t.nom).includes(q)) : [];
}

export function findTransportCars(cars, query) {
  const q = normalizeTransport(query);
  return [...cars].filter(c => !q || normalizeTransport(c.code).includes(q) ||
    normalizeTransport(c.immatriculation).includes(q) || matchingStops(c,q).length > 0)
    .sort((a,b)=>a.code.localeCompare(b.code,"fr",{numeric:true}));
}
