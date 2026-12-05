import { useEffect, useRef } from "react";

export default function usePolling(callback, interval, enabled = true) {
  const callbackRef = useRef(callback);
  const inFlightRef = useRef(false);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled) return undefined;

    let timer = 0;
    const run = async () => {
      if (document.hidden || inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        await callbackRef.current();
      } catch (error) {
        console.warn("Actualisation temporairement indisponible", error?.name || "Error");
      } finally {
        inFlightRef.current = false;
      }
    };

    void run();
    timer = window.setInterval(run, interval);
    const onVisibility = () => {
      if (!document.hidden) void run();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, interval]);
}
