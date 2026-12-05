const API = window.location.origin;
const CANTINE_DATA_CACHE_TTL = 5000;
let cantineDataCache = null;

function errorText(data, fallback) {
  return typeof data?.detail === "string" && data.detail !== "Internal Server Error"
    ? data.detail
    : fallback;
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function mondayOf(date) {
  const monday = new Date(date);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
}

function todayInMadagascar() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Indian/Antananarivo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

async function fetchCantineData(token, role, weekStart, includeCollaborators) {
  const headers = { Authorization: `Bearer ${token}` };
  const week = encodeURIComponent(weekStart);
  const canManage = ["production", "rh", "support"].includes(role);
  const requests = [
    fetch(`${API}/cantine?week_start=${week}`, { headers, signal: AbortSignal.timeout(15000) }),
    fetch(`${API}/cantine/disponibles?week_start=${week}`, { headers, signal: AbortSignal.timeout(15000) }),
  ];
  let collaboratorsIndex = -1;
  if (canManage && includeCollaborators) {
    collaboratorsIndex = requests.length;
    requests.push(fetch(`${API}/cantine/collaborateurs`, { headers, signal: AbortSignal.timeout(15000) }));
  }
  let mailActionsIndex = -1;
  if (role === "rh") {
    mailActionsIndex = requests.length;
    requests.push(fetch(`${API}/cantine/rh/actions-mail?week_start=${week}`, { headers, signal: AbortSignal.timeout(15000) }));
  }
  const responses = await Promise.all(requests);
  if (responses.some((response) => response.status === 401)) {
    const sessionError = new Error("Votre session a expiré. Veuillez vous reconnecter.");
    sessionError.status = 401;
    throw sessionError;
  }

  const entriesResponse = responses[0];
  const mealsResponse = responses[1];
  const collaboratorsResponse = collaboratorsIndex >= 0 ? responses[collaboratorsIndex] : null;
  const mailActionsResponse = mailActionsIndex >= 0 ? responses[mailActionsIndex] : null;
  const [entriesData, mealsData, collaboratorsData, mailActionsData] = await Promise.all([
    entriesResponse.json().catch(() => null),
    mealsResponse.json().catch(() => null),
    collaboratorsResponse ? collaboratorsResponse.json().catch(() => null) : Promise.resolve([]),
    mailActionsResponse ? mailActionsResponse.json().catch(() => null) : Promise.resolve(null),
  ]);
  const entriesValid = entriesResponse.ok && Array.isArray(entriesData);
  const mealsValid = mealsResponse.ok && Array.isArray(mealsData);
  const collaboratorsValid = !collaboratorsResponse
    || (collaboratorsResponse.ok && Array.isArray(collaboratorsData));
  const mailActionsValid = !mailActionsResponse
    || (mailActionsResponse.ok && Array.isArray(mailActionsData));
  if (
    (entriesResponse.ok && !Array.isArray(entriesData))
    || (mealsResponse.ok && !Array.isArray(mealsData))
    || (collaboratorsResponse?.ok && !Array.isArray(collaboratorsData))
    || (mailActionsResponse?.ok && !Array.isArray(mailActionsData))
  ) {
    console.warn("Réponse Cantine inattendue.");
  }
  const errors = [];
  if (!entriesValid) {
    errors.push(errorText(entriesData, `Impossible de charger le planning Cantine (HTTP ${entriesResponse.status}).`));
  }
  if (!mealsValid) {
    errors.push(errorText(mealsData, `Impossible de charger les repas à attribuer (HTTP ${mealsResponse.status}).`));
  }
  if (!collaboratorsValid) {
    errors.push(errorText(collaboratorsData, `Impossible de charger les collaborateurs (HTTP ${collaboratorsResponse.status}).`));
  }
  if (!mailActionsValid) {
    errors.push(errorText(mailActionsData, `Impossible de charger les actions RH (HTTP ${mailActionsResponse.status}).`));
  }
  return {
    entries: entriesValid ? entriesData : null,
    meals: mealsValid ? mealsData : null,
    mealsValid,
    collaborators: !collaboratorsResponse ? null : collaboratorsValid ? collaboratorsData : null,
    mailActions: !mailActionsResponse ? null : mailActionsValid ? mailActionsData : null,
    error: errors.join(" "),
  };
}

export function getCachedCantineData(token, role, weekStart) {
  const isMatchingCache = cantineDataCache
    && cantineDataCache.token === token
    && cantineDataCache.role === role
    && cantineDataCache.weekStart === weekStart;
  if (!isMatchingCache) return null;
  return cantineDataCache.data;
}

export function loadCantineData(token, role, weekStart, includeCollaborators, forceRefresh = false) {
  const isMatchingCache = cantineDataCache
    && cantineDataCache.token === token
    && cantineDataCache.role === role
    && cantineDataCache.weekStart === weekStart;
  if (isMatchingCache && !cantineDataCache.data && (!includeCollaborators || cantineDataCache.hasCollaborators)) return cantineDataCache.promise;
  if (
    isMatchingCache
    && !forceRefresh
    && !cantineDataCache.data?.error
    && Date.now() - cantineDataCache.loadedAt <= CANTINE_DATA_CACHE_TTL
    && (!includeCollaborators || cantineDataCache.hasCollaborators)
  ) {
    return cantineDataCache.promise;
  }

  const cacheEntry = {
    token,
    role,
    weekStart,
    hasCollaborators: includeCollaborators,
    loadedAt: 0,
    data: null,
    promise: null,
  };
  cacheEntry.promise = fetchCantineData(token, role, weekStart, includeCollaborators)
    .then((data) => {
      cacheEntry.data = data;
      cacheEntry.loadedAt = Date.now();
      return data;
    })
    .catch((loadError) => {
      if (cantineDataCache === cacheEntry) cantineDataCache = null;
      throw loadError;
    });
  cantineDataCache = cacheEntry;
  return cacheEntry.promise;
}

export function invalidateCantineDataCache() {
  cantineDataCache = null;
}

export function preloadCantineData(token, role) {
  if (!token || !role) return Promise.resolve(null);
  const today = todayInMadagascar();
  const weekStart = dateKey(mondayOf(new Date(`${today}T00:00:00`)));
  const includeCollaborators = ["production", "rh", "support"].includes(role);
  return loadCantineData(token, role, weekStart, includeCollaborators);
}
