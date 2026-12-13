import { useCallback, useEffect, useState } from "react";

const getSpeechRecognitionConstructor = () => {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
};

let recognitionInstance = null;
let currentState = {
  transcript: "",
  listening: false,
  finalTranscript: "",
  interimTranscript: "",
};
const stateListeners = new Set();

const notifyListeners = () => {
  const snapshot = { ...currentState };
  stateListeners.forEach((fn) => fn(snapshot));
};

const ensureInstance = () => {
  const Ctor = getSpeechRecognitionConstructor();
  if (!Ctor) return null;
  if (!recognitionInstance) {
    const rec = new Ctor();
    rec.lang = "en-US";
    rec.interimResults = true;
    rec.continuous = false;

    rec.onstart = () => {
      currentState = { ...currentState, listening: true };
      notifyListeners();
    };

    rec.onend = () => {
      currentState = { ...currentState, listening: false };
      notifyListeners();
    };

    rec.onerror = (event) => {
      if (event?.error !== "no-speech" && event?.error !== "aborted") {
        console.warn("Speech recognition error:", event?.error);
      }
      currentState = { ...currentState, listening: false };
      notifyListeners();
    };

    rec.onresult = (event) => {
      let finalChunk = "";
      let interimChunk = "";
      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i];
        const piece = result[0]?.transcript || "";
        if (result.isFinal) {
          finalChunk += piece;
        } else {
          interimChunk += piece;
        }
      }
      const combined = `${finalChunk}${interimChunk}`.trim();
      currentState = {
        ...currentState,
        finalTranscript: finalChunk.trim(),
        interimTranscript: interimChunk.trim(),
        transcript: combined,
      };
      notifyListeners();
    };

    recognitionInstance = rec;
  }
  return recognitionInstance;
};

const SpeechRecognition = {
  browserSupportsSpeechRecognition() {
    return Boolean(getSpeechRecognitionConstructor());
  },
  async startListening(options = {}) {
    const rec = ensureInstance();
    if (!rec) {
      throw new Error("Speech recognition is not supported in this browser.");
    }
    rec.continuous = Boolean(options.continuous);
    rec.interimResults = options.interimResults !== undefined ? Boolean(options.interimResults) : true;
    rec.lang = options.language || "en-US";

    if (currentState.listening) {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    try {
      rec.start();
    } catch (err) {
      // If already started, treat as listening
      if (!String(err?.message || "").toLowerCase().includes("already started")) {
        throw err;
      }
    }
  },
  stopListening() {
    if (!recognitionInstance) return;
    try {
      recognitionInstance.stop();
    } catch {
      // ignore
    }
  },
  abortListening() {
    if (!recognitionInstance) return;
    try {
      recognitionInstance.abort();
    } catch {
      // ignore
    }
    currentState = { ...currentState, listening: false };
    notifyListeners();
  },
  resetTranscript() {
    currentState = {
      ...currentState,
      transcript: "",
      finalTranscript: "",
      interimTranscript: "",
    };
    notifyListeners();
  },
};

export default SpeechRecognition;

export function useSpeechRecognition() {
  const [state, setState] = useState(() => ({ ...currentState }));

  useEffect(() => {
    const listener = (next) => setState(next);
    stateListeners.add(listener);
    return () => {
      stateListeners.delete(listener);
    };
  }, []);

  const resetTranscript = useCallback(() => {
    SpeechRecognition.resetTranscript();
  }, []);

  return {
    transcript: state.transcript,
    interimTranscript: state.interimTranscript,
    finalTranscript: state.finalTranscript,
    listening: state.listening,
    resetTranscript,
    browserSupportsSpeechRecognition: SpeechRecognition.browserSupportsSpeechRecognition(),
    isMicrophoneAvailable: true,
  };
}

export const microphoneConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

export const getMicrophoneErrorMessage = (error) => {
  if (!window.isSecureContext && window.location.hostname !== "localhost") {
    return "Microphone access requires HTTPS.";
  }
  if (error?.name === "NotAllowedError" || error?.name === "SecurityError") {
    return "Please allow microphone access and try again.";
  }
  if (error?.name === "NotFoundError" || error?.name === "DevicesNotFoundError") {
    return "No microphone was found.";
  }
  return error?.message || "Unable to access the microphone. Please try again.";
};

export const openMicrophoneStream = async () => {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone input is not supported in this browser.");
  }
  if (!window.isSecureContext && window.location.hostname !== "localhost") {
    throw new DOMException("Microphone access requires HTTPS.", "SecurityError");
  }
  return navigator.mediaDevices.getUserMedia({
    audio: microphoneConstraints,
  });
};

export const requestMicrophonePermission = async () => {
  const permissionStream = await openMicrophoneStream();
  permissionStream.getTracks().forEach((track) => track.stop());
};

export const startSpeechListening = async (options = {}) => {
  await requestMicrophonePermission();
  await SpeechRecognition.startListening(options);
};
