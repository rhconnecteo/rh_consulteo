import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const STORAGE_KEY = "notification-sound-enabled";
const NotificationSoundContext = createContext(null);
let audioContext = null;

async function activateAudioContext() {
  const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextConstructor) {
    throw new Error("Ce navigateur ne prend pas en charge les notifications sonores.");
  }
  if (!audioContext) audioContext = new AudioContextConstructor();
  if (audioContext.state === "suspended") await audioContext.resume();
  if (audioContext.state !== "running") {
    throw new Error("Le son est bloqué par le navigateur. Cliquez sur « Activer le son ».");
  }
}

function playNotificationTone() {
  if (!audioContext || audioContext.state !== "running") return;
  const start = audioContext.currentTime;
  [784, 1047].forEach((frequency, index) => {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const noteStart = start + index * 0.14;
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, noteStart);
    gain.gain.setValueAtTime(0.0001, noteStart);
    gain.gain.linearRampToValueAtTime(0.12, noteStart + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.22);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(noteStart);
    oscillator.stop(noteStart + 0.23);
  });
}

export function NotificationSoundProvider({ children }) {
  const [enabled, setEnabled] = useState(() => {
    try {
      return window.localStorage.getItem(STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [error, setError] = useState("");

  useEffect(() => {
    if (!enabled) return undefined;
    const resumeOnInteraction = () => {
      activateAudioContext().catch((activationError) => {
        setEnabled(false);
        setError(activationError.message);
        try {
          window.localStorage.setItem(STORAGE_KEY, "0");
        } catch {
          setError("Impossible de mémoriser le réglage sonore dans ce navigateur.");
        }
      });
    };
    window.addEventListener("pointerdown", resumeOnInteraction, { once: true });
    return () => window.removeEventListener("pointerdown", resumeOnInteraction);
  }, [enabled]);

  const toggle = useCallback(async () => {
    if (enabled) {
      setEnabled(false);
      setError("");
      try {
        window.localStorage.setItem(STORAGE_KEY, "0");
      } catch {
        setError("Impossible de mémoriser le réglage sonore dans ce navigateur.");
      }
      return;
    }
    try {
      await activateAudioContext();
      window.localStorage.setItem(STORAGE_KEY, "1");
      setError("");
      setEnabled(true);
    } catch (activationError) {
      setError(activationError.message || "Impossible d’activer le son.");
    }
  }, [enabled]);

  return (
    <NotificationSoundContext.Provider value={{ enabled, error, toggle }}>
      {children}
    </NotificationSoundContext.Provider>
  );
}

function useSoundControls() {
  const controls = useContext(NotificationSoundContext);
  if (!controls) {
    throw new Error("NotificationSoundProvider doit entourer les composants qui utilisent le son.");
  }
  return controls;
}

export default function useNotificationSound(notification) {
  const controls = useSoundControls();
  const previousNotification = useRef("");

  useEffect(() => {
    const currentNotification = notification || "";
    if (controls.enabled && currentNotification && currentNotification !== previousNotification.current) {
      playNotificationTone();
    }
    previousNotification.current = currentNotification;
  }, [controls.enabled, notification]);

  return controls;
}

export function useNotificationSoundControl() {
  return useSoundControls();
}
