import { useEffect, useState } from "react";

// One lightweight API request for all authorized modules, even if not open.
export default function useSidebarNotifications(token, role, allowedModules, onExpired) {
  const scope = JSON.stringify([token, role, allowedModules]);
  const [snapshot, setSnapshot] = useState({scope:"", counts:{}});
  useEffect(() => {
    if (!token || !Array.isArray(allowedModules) || !allowedModules.length) return;
    let alive = true, inFlight = false, controller;
    async function refresh() {
      if (!alive || inFlight || document.hidden) return;
      inFlight = true;
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch("/auth/notification-counts", {
          headers: { Authorization: "Bearer " + token },
          cache: "no-store", signal: controller.signal,
        });
        if (!alive) return;
        if (response.status === 401) { onExpired(); return; }
        if (!response.ok) return;
        const data = await response.json();
        if (!alive) return;
        const counts = Object.fromEntries(allowedModules.filter(m => Number.isInteger(data[m]) && data[m]>0).map(m => [m,data[m]]));
        setSnapshot({scope, counts});
      } catch {
        // Keep the last successful counts for the same session; retry automatically.
      } finally {
        window.clearTimeout(timeout);
        inFlight = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 5000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {alive=false; controller?.abort(); window.clearInterval(timer); window.removeEventListener("focus",refresh); document.removeEventListener("visibilitychange",refresh);};
  }, [token, role, allowedModules, onExpired, scope]);
  return snapshot.scope === scope ? snapshot.counts : {};
}
