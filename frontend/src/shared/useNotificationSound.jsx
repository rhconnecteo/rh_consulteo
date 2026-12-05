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

export const SOUND_CHOICES = { classic: ["Classique", [784,1047]], soft: ["Doux", [523,659,784]], bell: ["Cloche", [1047,784,1047]], alert: ["Dynamique", [659,880,1175]], chime: ["Carillon", [880,1175,1568]] };
function playNotificationTone(sound = "classic", volume = 0.6) {
  if (!audioContext || audioContext.state !== "running") return;
  const start = audioContext.currentTime;
  (SOUND_CHOICES[sound] || SOUND_CHOICES.classic)[1].forEach((frequency, index) => {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const noteStart = start + index * 0.14;
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, noteStart);
    gain.gain.setValueAtTime(0.0001, noteStart);
    gain.gain.linearRampToValueAtTime(0.12 * Math.max(0.01, volume), noteStart + 0.025);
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
  const [sound, setSound] = useState(()=>{try{return localStorage.getItem("notification-tone") || "classic"}catch{return "classic"}});
  const [volume, setVolume] = useState(()=>{try{return Math.max(0,Math.min(1,Number(localStorage.getItem("notification-volume") ?? 0.6)))}catch{return 0.6}});
  const chooseSound = value => {setSound(value);try{localStorage.setItem("notification-tone",value)}catch{/* storage unavailable */}};
  const changeVolume = value => {setVolume(value);try{localStorage.setItem("notification-volume",String(value))}catch{/* storage unavailable */}};
  const preview = async () => {try{await activateAudioContext();if(volume>0)playNotificationTone(sound,volume);setError("")}catch(e){setError(e.message)}};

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
    <NotificationSoundContext.Provider value={{ enabled, error, toggle, sound, volume, chooseSound, changeVolume, preview }}>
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
      if(controls.volume>0)playNotificationTone(controls.sound,controls.volume);
    }
    previousNotification.current = currentNotification;
  }, [controls.enabled, controls.sound, controls.volume, notification]);

  return controls;
}

export function useNotificationSoundControl() {
  return useSoundControls();
}
