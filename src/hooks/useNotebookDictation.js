import { useEffect, useRef, useState } from "react";
import { createDashboardChatVoiceCapture } from "../utils/dashboardChatVoiceCapture";

// Stop transcription and restore the wake listener whenever the active prompt changes.
export default function useNotebookDictation({ enabled, promptId, response, setResponse, voiceAssistant }) {
  const capture = useRef(null);
  const [listening, setListening] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState("");
  useEffect(() => {
    setListening(false);
    setVoiceMessage("");
    if (!enabled) return undefined;
    const stopWhenHidden = () => {
      if (document.hidden) capture.current?.finish();
    };
    document.addEventListener("visibilitychange", stopWhenHidden);
    return () => {
      document.removeEventListener("visibilitychange", stopWhenHidden);
      const previous = capture.current;
      capture.current = null;
      previous?.cancel();
    };
  }, [enabled, promptId]);

  const toggleDictation = () => {
    if (capture.current?.isActive()) {
      capture.current.finish();
      return;
    }
    const prefix = response && !/\s$/u.test(response) ? response + " " : response;
    const restoreWake = voiceAssistant?.wakeMode;
    if (restoreWake) voiceAssistant.pauseWakeMode?.();
    const voice = createDashboardChatVoiceCapture({
      onStart: () => {
        setListening(true);
        setVoiceMessage("");
      },
      onTranscript: (text) => {
        if (capture.current === voice) setResponse(text ? prefix + text : response);
      },
      onError: (message, code) => {
        setVoiceMessage(code === "not-allowed" || code === "service-not-allowed"
          ? "Microphone access was denied. You can still type your answer." : message);
      },
      onStop: () => {
        if (capture.current === voice) setListening(false);
        if (!restoreWake) return;
        try {
          if (window.localStorage.getItem("prepmatrix_wake_mode") !== "true") return;
        } catch {
          // Keep the existing wake preference when browser storage is restricted.
        }
        voiceAssistant.setWakeMode?.(true);
      },
    });
    capture.current = voice;
    voice.start();
  };

  return { capture, listening, voiceMessage, setVoiceMessage, toggleDictation };
}
