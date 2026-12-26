import { useState, useEffect, useRef, useCallback } from "react";
import {
  fetchPhoneControlStatus,
  processPhoneVoiceApi,
  processPhoneVoiceAudioApi,
  getPhoneLiveWsUrl,
  float32ToPcm16Base64,
  calculateRmsLevel,
  decodePcm24Base64ToAudioBuffer,
  findBestBanglaVoice,
} from "../utils/phoneControlHelpers";

export type VoiceCallState =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "permission_denied"
  | "error";

export type VoiceConnectionMode = "" | "live_ws" | "speech_loop" | "audio_turn";

export interface UseSajjatVoiceEngineOptions {
  mode: "call" | "phone";
  aiBrandName?: string;
  language?: "bn" | "en";
  captureVideoFrame?: () => string | null;
}

export function formatVoiceDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

function appendTranscriptChunk(prev: string, chunk: string, limit = 320): string {
  if (!chunk) return prev;
  if (!prev) return chunk.trimStart().slice(-limit);
  const needsSpace =
    !/\s$/.test(prev) &&
    !/^\s/.test(chunk) &&
    !/^[.,!?;:।]/.test(chunk);
  return `${prev}${needsSpace ? " " : ""}${chunk}`.slice(-limit);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Audio read failed"));
      }
    };
    reader.onerror = () => reject(reader.error || new Error("Audio read error"));
    reader.readAsDataURL(blob);
  });
}

export function useSajjatVoiceEngine(options: UseSajjatVoiceEngineOptions) {
  const { mode, aiBrandName = "Sajjat Ai", language = "bn", captureVideoFrame } = options;

  const [callState, setCallState] = useState<VoiceCallState>("idle");
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [connectionMode, setConnectionMode] = useState<VoiceConnectionMode>("");
  const [userTranscript, setUserTranscript] = useState<string>("");
  const [aiTranscript, setAiTranscript] = useState<string>("");
  const [errorDetail, setErrorDetail] = useState<string>("");
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true);
  const [callDuration, setCallDuration] = useState<number>(0);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [sessionTag, setSessionTag] = useState<string>("");
  const [isRecordingTurn, setIsRecordingTurn] = useState<boolean>(false);

  // Mutable refs for real-time audio callbacks (avoids stale React closures)
  const isMutedRef = useRef<boolean>(false);
  const audioEnabledRef = useRef<boolean>(true);
  const activeRef = useRef<boolean>(false);
  const setupCompletedRef = useRef<boolean>(false);
  const turnCompleteRef = useRef<boolean>(true);
  const isNewAiTurnRef = useRef<boolean>(true);
  const connectionModeRef = useRef<VoiceConnectionMode>("");
  const historyRef = useRef<Array<{ role: "user" | "assistant"; text: string }>>([]);
  const captureFrameRef = useRef(captureVideoFrame);
  captureFrameRef.current = captureVideoFrame;

  const wsRef = useRef<WebSocket | null>(null);
  const wsConnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const frameTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const nextPlaybackTimeRef = useRef<number>(0);

  const fallbackLoopActiveRef = useRef<boolean>(false);
  const recognitionRef = useRef<any>(null);
  const speechRecErrorCountRef = useRef<number>(0);
  const capturedTranscriptRef = useRef<string>("");
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speechWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speechKeepAliveRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const updateConnectionMode = useCallback((next: VoiceConnectionMode) => {
    connectionModeRef.current = next;
    setConnectionMode(next);
  }, []);

  const clearSpeechTimers = useCallback(() => {
    if (speechWatchdogRef.current) {
      clearTimeout(speechWatchdogRef.current);
      speechWatchdogRef.current = null;
    }
    if (speechKeepAliveRef.current) {
      clearInterval(speechKeepAliveRef.current);
      speechKeepAliveRef.current = null;
    }
  }, []);

  const stopAllPlayback = useCallback(() => {
    clearSpeechTimers();
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // ignore
      }
    });
    activeSourcesRef.current = [];
    if (outputAudioCtxRef.current) {
      nextPlaybackTimeRef.current = outputAudioCtxRef.current.currentTime;
    } else {
      nextPlaybackTimeRef.current = 0;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, [clearSpeechTimers]);

  const resumeAudioPlayback = useCallback(() => {
    if (inputAudioCtxRef.current?.state === "suspended") {
      inputAudioCtxRef.current.resume().catch(() => {});
    }
    if (outputAudioCtxRef.current?.state === "suspended") {
      outputAudioCtxRef.current.resume().catch(() => {});
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.resume();
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    isMutedRef.current = isMuted;
    if (micStreamRef.current) {
      micStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !isMuted;
      });
    }
    if (isMuted) {
      setMicLevel(0);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ type: "audioStreamEnd" }));
        } catch {
          // ignore
        }
      }
    }
  }, [isMuted]);

  useEffect(() => {
    audioEnabledRef.current = audioEnabled;
    if (!audioEnabled) {
      stopAllPlayback();
    }
  }, [audioEnabled, stopAllPlayback]);

  // Timer ONLY runs after live session setup is verified and active
  const isConnected =
    callState === "listening" || callState === "speaking" || callState === "thinking";

  useEffect(() => {
    if (isConnected) {
      if (!timerRef.current) {
        timerRef.current = setInterval(() => {
          setCallDuration((prev) => prev + 1);
        }, 1000);
      }
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isConnected]);

  const cleanupResources = useCallback(() => {
    activeRef.current = false;
    setupCompletedRef.current = false;
    fallbackLoopActiveRef.current = false;
    speechRecErrorCountRef.current = 0;

    if (wsConnectTimeoutRef.current) {
      clearTimeout(wsConnectTimeoutRef.current);
      wsConnectTimeoutRef.current = null;
    }

    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (frameTimerRef.current) {
      clearInterval(frameTimerRef.current);
      frameTimerRef.current = null;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }

    if (mediaRecorderRef.current) {
      try {
        mediaRecorderRef.current.ondataavailable = null;
        mediaRecorderRef.current.onstop = null;
        if (mediaRecorderRef.current.state !== "inactive") {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      mediaRecorderRef.current = null;
    }
    recordedChunksRef.current = [];
    setIsRecordingTurn(false);

    stopAllPlayback();

    if (processorRef.current) {
      try {
        processorRef.current.onaudioprocess = null;
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }

    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceNodeRef.current = null;
    }

    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {
        // ignore
      }
      silentGainRef.current = null;
    }

    if (inputAudioCtxRef.current) {
      inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }

    if (outputAudioCtxRef.current) {
      outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
    }

    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      micStreamRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    setMicLevel(0);
  }, [stopAllPlayback]);

  const endSession = useCallback(() => {
    cleanupResources();
    setCallState("idle");
    setStatusMessage("");
    updateConnectionMode("");
    setCallDuration(0);
  }, [cleanupResources, updateConnectionMode]);

  const acquireMicrophoneStream = useCallback(async (): Promise<MediaStream | null> => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCallState("permission_denied");
      setStatusMessage("মাইক্রোফোন সমর্থিত নয়");
      setErrorDetail(
        "এই ব্রাউজার বা পরিবেশে Microphone অ্যাক্সেস সমর্থিত নয়। অনুগ্রহ করে HTTPS-এ Google Chrome ব্যবহার করুন।"
      );
      return null;
    }

    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (firstErr: any) {
      if (
        firstErr?.name === "NotAllowedError" ||
        firstErr?.name === "PermissionDeniedError"
      ) {
        setCallState("permission_denied");
        setStatusMessage("মাইক্রোফোন অনুমতি প্রয়োজন");
        setErrorDetail(
          "Chrome-এ মাইক্রোফোন অনুমতি দেওয়া হয়নি। ঠিকানা বারের বাম দিকের লক/সেটিংস আইকনে ট্যাপ করে Permissions → Microphone → Allow নির্বাচন করে আবার চেষ্টা করুন।"
        );
        return null;
      }

      // Retry with generic audio constraints (helps Android Chrome & desktop hardware variance)
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (retryErr: any) {
        const isDenied =
          retryErr?.name === "NotAllowedError" ||
          retryErr?.name === "PermissionDeniedError";
        const isNotFound =
          retryErr?.name === "NotFoundError" ||
          retryErr?.name === "DevicesNotFoundError";

        setCallState(isDenied ? "permission_denied" : "error");
        setStatusMessage(
          isDenied
            ? "মাইক্রোফোন অনুমতি প্রয়োজন"
            : isNotFound
            ? "মাইক্রোফোন পাওয়া যায়নি"
            : "মাইক্রোফোন চালু করা যায়নি"
        );
        setErrorDetail(
          isDenied
            ? "Chrome Settings → Site settings → Microphone থেকে এই সাইটের জন্য Allow করুন।"
            : isNotFound
            ? "আপনার ডিভাইসে কোনো সক্রিয় মাইক্রোফোন শনাক্ত হয়নি। হেডসেট বা মাইক্রোফোন সংযুক্ত করে আবার চেষ্টা করুন।"
            : retryErr?.message || "মাইক্রোফোন Stream তৈরি করা যায়নি।"
        );
        return null;
      }
    }
  }, []);

  // Safe SpeechSynthesis helper with Chrome hang watchdog
  const speakViaBrowserTts = useCallback(
    (replyText: string, onDone: () => void) => {
      clearSpeechTimers();

      if (
        !audioEnabledRef.current ||
        typeof window === "undefined" ||
        !("speechSynthesis" in window) ||
        !replyText.trim()
      ) {
        onDone();
        return;
      }

      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }

      const clean = replyText.replace(/[*#`_~>]/g, "").replace(/\s+/g, " ").trim();
      if (!clean) {
        onDone();
        return;
      }

      let finished = false;
      const finishOnce = () => {
        if (finished) return;
        finished = true;
        clearSpeechTimers();
        onDone();
      };

      const utter = new SpeechSynthesisUtterance(clean);
      const voices = window.speechSynthesis.getVoices();
      const { voice } = findBestBanglaVoice(voices);
      const hasBn = /[\u0980-\u09FF]/.test(clean);
      if (hasBn && voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      } else if (!hasBn) {
        const enVoice = voices.find((v) => v.lang.toLowerCase().startsWith("en"));
        if (enVoice) utter.voice = enVoice;
        utter.lang = "en-US";
      } else {
        utter.lang = "bn-BD";
      }

      utter.onstart = () => {
        if (activeRef.current && !finished) {
          setCallState("speaking");
          setStatusMessage(`${aiBrandName} কথা বলছে...`);
        }
      };
      utter.onend = finishOnce;
      utter.onerror = finishOnce;

      // Chrome long-utterance bug workaround: keep synthesis awake + safety watchdog
      speechKeepAliveRef.current = setInterval(() => {
        try {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
        } catch {
          // ignore
        }
      }, 3500);

      const estimatedMaxMs = Math.min(25000, Math.max(6000, clean.length * 140));
      speechWatchdogRef.current = setTimeout(finishOnce, estimatedMaxMs);

      try {
        window.speechSynthesis.speak(utter);
      } catch {
        finishOnce();
      }
    },
    [aiBrandName, clearSpeechTimers]
  );

  // Attach RMS microphone meter safely to existing micStream
  const attachMicMeter = useCallback(async (micStream: MediaStream) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const meterCtx = inputAudioCtxRef.current || new AudioCtx();
      if (meterCtx.state === "suspended") await meterCtx.resume().catch(() => {});
      inputAudioCtxRef.current = meterCtx;

      if (processorRef.current) {
        try {
          processorRef.current.onaudioprocess = null;
          processorRef.current.disconnect();
        } catch {
          // ignore
        }
      }
      if (sourceNodeRef.current) {
        try {
          sourceNodeRef.current.disconnect();
        } catch {
          // ignore
        }
      }

      const source = meterCtx.createMediaStreamSource(micStream);
      sourceNodeRef.current = source;
      const processor = meterCtx.createScriptProcessor(2048, 1, 1);
      processorRef.current = processor;
      const silentGain = meterCtx.createGain();
      silentGain.gain.value = 0;
      silentGainRef.current = silentGain;

      processor.onaudioprocess = (e) => {
        if (!activeRef.current || isMutedRef.current) {
          setMicLevel(0);
          return;
        }
        setMicLevel(calculateRmsLevel(e.inputBuffer.getChannelData(0)));
      };

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(meterCtx.destination);
    } catch {
      // ignore meter init error
    }
  }, []);

  // Audio Turn Recording (MediaRecorder fallback for browsers without Web Speech API)
  const submitRecordedBlob = useCallback(
    async (blob: Blob) => {
      if (!activeRef.current || !fallbackLoopActiveRef.current) return;
      if (blob.size < 1200) {
        setCallState("listening");
        setStatusMessage("শুনছি... বোতামে চেপে কথা বলুন");
        return;
      }

      setCallState("thinking");
      setStatusMessage("আপনার কথা শোনা হয়েছে, উত্তর তৈরি হচ্ছে...");

      try {
        const audioBase64 = await blobToBase64(blob);
        const hasScreen = Boolean(captureFrameRef.current?.());
        const res = await processPhoneVoiceAudioApi({
          audioBase64,
          mimeType: blob.type || "audio/webm",
          language,
          hasScreenShare: hasScreen,
          history: historyRef.current.slice(-4),
        });

        if (!activeRef.current || !fallbackLoopActiveRef.current) return;

        if (!res.success && res.errorCode === "MISSING_API_KEY") {
          cleanupResources();
          setCallState("error");
          setStatusMessage("API Key অনুপস্থিত");
          setErrorDetail(res.error || "সার্ভারে এআই API Key সেট করুন।");
          return;
        }

        if (res.transcript) {
          setUserTranscript(res.transcript);
          historyRef.current.push({ role: "user", text: res.transcript });
        }

        const reply =
          res.result?.spokenReply || res.error || "আমি শুনতে পেয়েছি, অনুগ্রহ করে আবার বলুন।";
        setAiTranscript(reply);
        historyRef.current.push({ role: "assistant", text: reply });

        speakViaBrowserTts(reply, () => {
          if (fallbackLoopActiveRef.current && activeRef.current) {
            setCallState("listening");
            setStatusMessage("কথা বলতে 'মাইক রেকর্ড' বাটনে ট্যাপ করুন");
          }
        });
      } catch (err: any) {
        if (!activeRef.current) return;
        setCallState("listening");
        setStatusMessage(err?.message || "অডিও পাঠাতে সমস্যা হয়েছে, আবার চেষ্টা করুন");
      }
    },
    [cleanupResources, language, speakViaBrowserTts]
  );

  const toggleAudioRecordingTurn = useCallback(() => {
    if (!activeRef.current || connectionModeRef.current !== "audio_turn") return;
    if (isMutedRef.current) {
      setStatusMessage("মাইক্রোফোন মিউট করা আছে");
      return;
    }
    const stream = micStreamRef.current;
    if (!stream) return;

    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
      setIsRecordingTurn(false);
      return;
    }

    if (typeof MediaRecorder === "undefined") {
      setCallState("error");
      setStatusMessage("অডিও রেকর্ডিং সমর্থিত নয়");
      setErrorDetail("এই ব্রাউজারে MediaRecorder পাওয়া যায়নি।");
      return;
    }

    try {
      const preferredMime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) =>
        MediaRecorder.isTypeSupported?.(t)
      );
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recordedChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };
      recorder.onstop = () => {
        setIsRecordingTurn(false);
        const chunks = recordedChunksRef.current;
        recordedChunksRef.current = [];
        if (chunks.length > 0 && activeRef.current) {
          const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          submitRecordedBlob(blob);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingTurn(true);
      setCallState("listening");
      setStatusMessage("রেকর্ড হচ্ছে... কথা বলা শেষ হলে আবার ট্যাপ করুন");
    } catch (err: any) {
      setIsRecordingTurn(false);
      setStatusMessage(err?.message || "রেকর্ডিং শুরু করা যায়নি");
    }
  }, [submitRecordedBlob]);

  // Browser Voice Loop (Web Speech API -> automatic upgrade to MediaRecorder Audio Turn if unavailable/failing)
  const startBrowserVoiceLoop = useCallback(
    async (micStream: MediaStream, preferAudioTurn = false) => {
      if (!activeRef.current) return;
      await attachMicMeter(micStream);
      fallbackLoopActiveRef.current = true;
      historyRef.current = [];

      const SpeechRec =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

      const switchToAudioTurnMode = (customGreeting?: string) => {
        if (!activeRef.current) return;
        updateConnectionMode("audio_turn");
        setCallState("listening");
        setStatusMessage("কথা বলতে 'কথা বলুন' বাটনে ট্যাপ করুন বা নিচে টাইপ করুন");
        if (customGreeting) {
          setAiTranscript(customGreeting);
          speakViaBrowserTts(customGreeting, () => {
            if (fallbackLoopActiveRef.current && activeRef.current) {
              setCallState("listening");
              setStatusMessage("কথা বলতে 'কথা বলুন' বাটনে ট্যাপ করুন");
            }
          });
        }
      };

      if (preferAudioTurn || !SpeechRec) {
        if (typeof MediaRecorder === "undefined") {
          cleanupResources();
          setCallState("error");
          setStatusMessage("ভয়েস কথোপকথন সমর্থিত নয়");
          setErrorDetail(
            "এই ব্রাউজারে WebSocket, Web Speech API বা MediaRecorder কোনোটাই সমর্থিত নয়। অনুগ্রহ করে Google Chrome ব্যবহার করুন।"
          );
          return;
        }
        const greeting = `হ্যালো! আমি ${aiBrandName}। অডিও-টার্ন মোড চালু হয়েছে — নিচের 'কথা বলুন' বাটনে ট্যাপ করে কথা বলুন।`;
        switchToAudioTurnMode(greeting);
        return;
      }

      updateConnectionMode("speech_loop");
      setCallState("listening");
      setStatusMessage("শুনছি... কথা বলুন");

      const listenNextTurn = () => {
        if (
          !fallbackLoopActiveRef.current ||
          !activeRef.current ||
          connectionModeRef.current !== "speech_loop"
        ) {
          return;
        }
        if (isMutedRef.current) {
          setTimeout(listenNextTurn, 400);
          return;
        }

        const rec = new SpeechRec();
        rec.lang = language === "en" ? "en-US" : "bn-BD";
        rec.continuous = false;
        rec.interimResults = true;
        capturedTranscriptRef.current = "";

        rec.onstart = () => {
          if (activeRef.current && connectionModeRef.current === "speech_loop") {
            setCallState("listening");
            setStatusMessage("শুনছি... কথা বলুন");
          }
        };

        rec.onresult = (ev: any) => {
          speechRecErrorCountRef.current = 0;
          let joined = "";
          for (let i = 0; i < ev.results.length; i++) {
            joined += ev.results[i][0].transcript;
          }
          capturedTranscriptRef.current = joined;
          setUserTranscript(joined);
        };

        rec.onerror = (ev: any) => {
          if (!fallbackLoopActiveRef.current || !activeRef.current) return;
          if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
            if (ev.error === "service-not-allowed" && typeof MediaRecorder !== "undefined") {
              switchToAudioTurnMode();
              return;
            }
            cleanupResources();
            setCallState("permission_denied");
            setStatusMessage("মাইক্রোফোন অনুমতি প্রয়োজন");
            setErrorDetail("মাইক্রোফোন অনুমতি বাতিল করা হয়েছে। Chrome Settings থেকে Allow করুন।");
            return;
          }

          if (ev.error !== "no-speech" && ev.error !== "aborted") {
            speechRecErrorCountRef.current += 1;
            if (speechRecErrorCountRef.current >= 3 && typeof MediaRecorder !== "undefined") {
              switchToAudioTurnMode(
                "ব্রাউজার স্পিচ সার্ভিসে সংযোগ সমস্যা হচ্ছে — অডিও রেকর্ড মোড চালু করা হলো।"
              );
              return;
            }
          }
          setTimeout(listenNextTurn, 500);
        };

        rec.onend = async () => {
          if (
            !fallbackLoopActiveRef.current ||
            !activeRef.current ||
            connectionModeRef.current !== "speech_loop"
          ) {
            return;
          }
          const spoken = capturedTranscriptRef.current.trim();
          if (spoken.length < 2) {
            setTimeout(listenNextTurn, 300);
            return;
          }

          historyRef.current.push({ role: "user", text: spoken });
          setCallState("thinking");
          setStatusMessage("উত্তর তৈরি হচ্ছে...");
          const hasScreen = Boolean(captureFrameRef.current?.());
          const res = await processPhoneVoiceApi({
            text: spoken,
            language,
            hasScreenShare: hasScreen,
            history: historyRef.current.slice(-4),
          });
          if (!fallbackLoopActiveRef.current || !activeRef.current) return;

          if (!res.success && res.errorCode === "MISSING_API_KEY") {
            cleanupResources();
            setCallState("error");
            setStatusMessage("API Key অনুপস্থিত");
            setErrorDetail(res.error || "সার্ভারে এআই API Key সেট করুন।");
            return;
          }

          const reply = res.result?.spokenReply || res.error || "আমি শুনতে পেয়েছি, আবার বলুন।";
          setAiTranscript(reply);
          historyRef.current.push({ role: "assistant", text: reply });
          speakViaBrowserTts(reply, () => {
            if (
              fallbackLoopActiveRef.current &&
              activeRef.current &&
              connectionModeRef.current === "speech_loop"
            ) {
              setCallState("listening");
              setStatusMessage("শুনছি... কথা বলুন");
              setTimeout(listenNextTurn, 250);
            }
          });
        };

        recognitionRef.current = rec;
        try {
          rec.start();
        } catch {
          setTimeout(listenNextTurn, 500);
        }
      };

      const greeting = `হ্যালো! আমি ${aiBrandName}। এখন আমি সরাসরি শুনতে পাচ্ছি, আপনি কথা বলুন।`;
      setAiTranscript(greeting);
      speakViaBrowserTts(greeting, () => {
        if (fallbackLoopActiveRef.current && activeRef.current) {
          listenNextTurn();
        }
      });
    },
    [
      aiBrandName,
      attachMicMeter,
      cleanupResources,
      language,
      speakViaBrowserTts,
      updateConnectionMode,
    ]
  );

  const fallbackFromLiveWs = useCallback(async () => {
    const savedStream = micStreamRef.current;
    if (!savedStream || !activeRef.current) return false;
    micStreamRef.current = null; // keep mic alive across fallback transition
    cleanupResources();
    activeRef.current = true;
    micStreamRef.current = savedStream;
    await startBrowserVoiceLoop(savedStream);
    return true;
  }, [cleanupResources, startBrowserVoiceLoop]);

  const startSession = useCallback(async () => {
    cleanupResources();
    activeRef.current = true;
    setupCompletedRef.current = false;
    setIsMuted(false);
    setAudioEnabled(true);
    setCallState("connecting");
    setStatusMessage("মাইক্রোফোন অনুমতি যাচাই হচ্ছে...");
    setErrorDetail("");
    setUserTranscript("");
    setAiTranscript("");
    setCallDuration(0);
    updateConnectionMode("");
    setSessionTag("");

    // Unlock WebAudio & SpeechSynthesis synchronously before async calls (autoplay policy safe)
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    let preInputCtx: AudioContext | null = null;
    let preOutputCtx: AudioContext | null = null;
    try {
      try {
        preInputCtx = new AudioCtx({ sampleRate: 16000 });
      } catch {
        preInputCtx = new AudioCtx();
      }
      try {
        preOutputCtx = new AudioCtx({ sampleRate: 24000 });
      } catch {
        preOutputCtx = new AudioCtx();
      }
      preInputCtx.resume().catch(() => {});
      preOutputCtx.resume().catch(() => {});
      inputAudioCtxRef.current = preInputCtx;
      outputAudioCtxRef.current = preOutputCtx;
      nextPlaybackTimeRef.current = preOutputCtx.currentTime;
    } catch {
      // handled cleanly below if AudioContext fails
    }

    // 1. Acquire actual Microphone Stream
    const micStream = await acquireMicrophoneStream();
    if (!micStream || !activeRef.current) {
      if (micStream) micStream.getTracks().forEach((t) => t.stop());
      return;
    }
    micStreamRef.current = micStream;
    micStream.getAudioTracks().forEach((t) => {
      t.enabled = !isMutedRef.current;
    });

    // 2. Check backend readiness
    setStatusMessage(`${aiBrandName} ভয়েস সার্ভারের সাথে সংযোগ হচ্ছে...`);
    const status = await fetchPhoneControlStatus();
    if (!activeRef.current) return;

    if (!status.configured) {
      cleanupResources();
      setCallState("error");
      setStatusMessage("API Key কনফিগার করা নেই");
      setErrorDetail(
        "সার্ভারে এআই API Key পাওয়া যায়নি। Secrets বা Environment Variables-এ কনফিগার করুন।"
      );
      return;
    }

    // Fallback gracefully on serverless environments where persistent WS is unavailable
    if (!status.liveWsSupported) {
      await startBrowserVoiceLoop(micStream);
      return;
    }

    // 3. Ensure WebAudio contexts (16kHz in / 24kHz out)
    let inputCtx = inputAudioCtxRef.current;
    let outputCtx = outputAudioCtxRef.current;

    try {
      if (!inputCtx) {
        try {
          inputCtx = new AudioCtx({ sampleRate: 16000 });
        } catch {
          inputCtx = new AudioCtx();
        }
        inputAudioCtxRef.current = inputCtx;
      }
      if (!outputCtx) {
        try {
          outputCtx = new AudioCtx({ sampleRate: 24000 });
        } catch {
          outputCtx = new AudioCtx();
        }
        outputAudioCtxRef.current = outputCtx;
      }
      if (inputCtx.state === "suspended") await inputCtx.resume().catch(() => {});
      if (outputCtx.state === "suspended") await outputCtx.resume().catch(() => {});
    } catch (audioErr: any) {
      cleanupResources();
      setCallState("error");
      setStatusMessage("অডিও সিস্টেম চালু করা যায়নি");
      setErrorDetail(audioErr?.message || "AudioContext সমর্থিত নয়।");
      return;
    }

    nextPlaybackTimeRef.current = outputCtx.currentTime;

    // 4. Connect to real-time WebSocket audio bridge
    const wsUrl = `${getPhoneLiveWsUrl()}?mode=${mode}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    // Guard against hanging WS handshakes behind reverse proxies
    wsConnectTimeoutRef.current = setTimeout(() => {
      if (!activeRef.current || setupCompletedRef.current) return;
      fallbackFromLiveWs().catch(() => {
        cleanupResources();
        setCallState("error");
        setStatusMessage("সংযোগ টাইমআউট হয়েছে");
        setErrorDetail("লাইভ ভয়েস সার্ভারে সংযোগ পেতে বেশি সময় লাগছে। অনুগ্রহ করে আবার চেষ্টা করুন।");
      });
    }, 10000);

    ws.onmessage = async (event) => {
      if (!activeRef.current) return;
      try {
        const msg = JSON.parse(event.data);

        if (msg.type === "ready") {
          if (wsConnectTimeoutRef.current) {
            clearTimeout(wsConnectTimeoutRef.current);
            wsConnectTimeoutRef.current = null;
          }
          setupCompletedRef.current = true;
          updateConnectionMode("live_ws");
          if (msg.sessionId) setSessionTag(String(msg.sessionId));
          setCallState("listening");
          setStatusMessage("সংযুক্ত — শুনছি, কথা বলুন");

          if (inputCtx.state === "suspended") await inputCtx.resume().catch(() => {});
          if (outputCtx.state === "suspended") await outputCtx.resume().catch(() => {});

          const source = inputCtx.createMediaStreamSource(micStream);
          sourceNodeRef.current = source;
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;

          processor.onaudioprocess = (e) => {
            if (!activeRef.current || ws.readyState !== WebSocket.OPEN) return;
            const channelData = e.inputBuffer.getChannelData(0);

            if (isMutedRef.current) {
              setMicLevel(0);
              return;
            }

            setMicLevel(calculateRmsLevel(channelData));
            const pcmBase64 = float32ToPcm16Base64(channelData, inputCtx.sampleRate);
            ws.send(JSON.stringify({ type: "audio", data: pcmBase64 }));
          };

          const silentGain = inputCtx.createGain();
          silentGain.gain.value = 0;
          silentGainRef.current = silentGain;

          source.connect(processor);
          processor.connect(silentGain);
          silentGain.connect(inputCtx.destination);

          if (captureFrameRef.current) {
            frameTimerRef.current = setInterval(() => {
              if (!activeRef.current || ws.readyState !== WebSocket.OPEN) return;
              const frame = captureFrameRef.current?.();
              if (frame) {
                const rawB64 = frame.includes(",") ? frame.split(",")[1] : frame;
                ws.send(JSON.stringify({ type: "video", data: rawB64 }));
              }
            }, 1500);
          }

          isNewAiTurnRef.current = true;
          ws.send(
            JSON.stringify({
              type: "text",
              text:
                mode === "call"
                  ? `হ্যালো ${aiBrandName}! আমি ভয়েস কলে যুক্ত হয়েছি। বাংলায় সংক্ষেপে শুভেচ্ছা জানিয়ে বলুন আপনি শুনতে পাচ্ছেন।`
                  : `হ্যালো ${aiBrandName}! আমি মোবাইল কন্ট্রোল লাইভ সেশনে যুক্ত হয়েছি। বাংলায় সংক্ষেপে বলুন আপনি প্রস্তুত।`,
            })
          );
        } else if (msg.type === "inputTranscript" && msg.text) {
          setUserTranscript((prev) => appendTranscriptChunk(prev, String(msg.text), 240));
        } else if (msg.type === "outputTranscript" && msg.text) {
          const chunk = String(msg.text);
          if (isNewAiTurnRef.current) {
            isNewAiTurnRef.current = false;
            setAiTranscript(chunk.trimStart().slice(-320));
          } else {
            setAiTranscript((prev) => appendTranscriptChunk(prev, chunk, 320));
          }
        } else if (msg.type === "audio" && msg.audio && outputAudioCtxRef.current) {
          turnCompleteRef.current = false;
          if (!audioEnabledRef.current) return;

          const ctx = outputAudioCtxRef.current;
          if (ctx.state === "suspended") await ctx.resume().catch(() => {});

          const buffer = decodePcm24Base64ToAudioBuffer(ctx, msg.audio);
          if (!buffer) return;

          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.connect(ctx.destination);

          const now = ctx.currentTime;
          if (nextPlaybackTimeRef.current < now) {
            nextPlaybackTimeRef.current = now;
          }
          source.start(nextPlaybackTimeRef.current);
          nextPlaybackTimeRef.current += buffer.duration;
          activeSourcesRef.current.push(source);

          setCallState("speaking");
          setStatusMessage(`${aiBrandName} কথা বলছে...`);

          source.onended = () => {
            activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
            if (
              activeRef.current &&
              activeSourcesRef.current.length === 0 &&
              turnCompleteRef.current
            ) {
              setCallState("listening");
              setStatusMessage("শুনছি... কথা বলুন");
            }
          };
        } else if (msg.type === "interrupted") {
          stopAllPlayback();
          turnCompleteRef.current = true;
          isNewAiTurnRef.current = true;
          if (activeRef.current) {
            setCallState("listening");
            setStatusMessage("শুনছি... কথা বলুন");
          }
        } else if (msg.type === "turnComplete") {
          turnCompleteRef.current = true;
          isNewAiTurnRef.current = true;
          setUserTranscript("");
          if (activeRef.current && activeSourcesRef.current.length === 0) {
            setCallState("listening");
            setStatusMessage("শুনছি... কথা বলুন");
          }
        } else if (msg.type === "error") {
          if (wsConnectTimeoutRef.current) {
            clearTimeout(wsConnectTimeoutRef.current);
            wsConnectTimeoutRef.current = null;
          }
          const canFallback =
            !setupCompletedRef.current &&
            msg.errorCode !== "MISSING_API_KEY" &&
            msg.errorCode !== "FEATURE_DISABLED";

          if (canFallback && (await fallbackFromLiveWs())) {
            return;
          }

          const errMsg = msg.message || `${aiBrandName} লাইভ ভয়েস সংযোগ ব্যর্থ হয়েছে।`;
          cleanupResources();
          setCallState("error");
          setStatusMessage("সংযোগ ব্যর্থ হয়েছে");
          setErrorDetail(errMsg);
        } else if (msg.type === "closed") {
          if (activeRef.current) {
            cleanupResources();
            setCallState("error");
            setStatusMessage("কল সংযোগ বিচ্ছিন্ন হয়েছে");
            setErrorDetail("ভয়েস সেশন বন্ধ হয়ে গেছে। পুনরায় সংযোগ করতে আবার চেষ্টা করুন।");
          }
        }
      } catch {
        // ignore malformed WS frames
      }
    };

    ws.onerror = () => {
      if (!activeRef.current) return;
      if (!setupCompletedRef.current) {
        fallbackFromLiveWs().then((didFallback) => {
          if (!didFallback && activeRef.current) {
            cleanupResources();
            setCallState("error");
            setStatusMessage("WebSocket সংযোগ ব্যর্থ হয়েছে");
            setErrorDetail("সার্ভারের সাথে লাইভ অডিও সংযোগ স্থাপন করা যায়নি। পুনরায় চেষ্টা করুন।");
          }
        });
      }
    };

    ws.onclose = (ev) => {
      if (!activeRef.current) return;
      const wasSetup = setupCompletedRef.current;
      if (!wasSetup) {
        fallbackFromLiveWs().then((didFallback) => {
          if (!didFallback && activeRef.current) {
            cleanupResources();
            setCallState("error");
            setStatusMessage("সংযোগ সম্পূর্ণ হয়নি");
            setErrorDetail(
              ev.reason || "ভয়েস সেশন সম্পূর্ণ হওয়ার আগেই সংযোগ বন্ধ হয়ে গেছে।"
            );
          }
        });
        return;
      }
      cleanupResources();
      setCallState("error");
      setStatusMessage("কল সংযোগ বিচ্ছিন্ন হয়েছে");
      setErrorDetail(
        ev.reason || "নেটওয়ার্ক বা সার্ভারের সাথে ভয়েস সংযোগ বিচ্ছিন্ন হয়েছে।"
      );
    };
  }, [
    acquireMicrophoneStream,
    aiBrandName,
    cleanupResources,
    fallbackFromLiveWs,
    mode,
    startBrowserVoiceLoop,
    stopAllPlayback,
    updateConnectionMode,
  ]);

  const sendTextToLive = useCallback(
    async (text: string): Promise<boolean> => {
      const cleanText = text.trim();
      if (!cleanText || !activeRef.current) return false;

      if (
        connectionModeRef.current === "live_ws" &&
        wsRef.current &&
        wsRef.current.readyState === WebSocket.OPEN
      ) {
        try {
          isNewAiTurnRef.current = true;
          setUserTranscript(cleanText);
          wsRef.current.send(JSON.stringify({ type: "text", text: cleanText }));
          return true;
        } catch {
          return false;
        }
      }

      if (
        connectionModeRef.current === "speech_loop" ||
        connectionModeRef.current === "audio_turn"
      ) {
        setUserTranscript(cleanText);
        historyRef.current.push({ role: "user", text: cleanText });
        setCallState("thinking");
        setStatusMessage("উত্তর তৈরি হচ্ছে...");
        const hasScreen = Boolean(captureFrameRef.current?.());
        const res = await processPhoneVoiceApi({
          text: cleanText,
          language,
          hasScreenShare: hasScreen,
          history: historyRef.current.slice(-4),
        });
        if (!activeRef.current) return false;

        const reply = res.result?.spokenReply || res.error || "আমি বুঝতে পেরেছি, বলুন।";
        setAiTranscript(reply);
        historyRef.current.push({ role: "assistant", text: reply });
        speakViaBrowserTts(reply, () => {
          if (activeRef.current) {
            setCallState("listening");
            setStatusMessage(
              connectionModeRef.current === "audio_turn"
                ? "কথা বলতে 'কথা বলুন' বাটনে ট্যাপ করুন"
                : "শুনছি... কথা বলুন"
            );
          }
        });
        return res.success;
      }

      return false;
    },
    [language, speakViaBrowserTts]
  );

  useEffect(() => {
    return () => {
      cleanupResources();
    };
  }, [cleanupResources]);

  return {
    callState,
    isConnected,
    connectionMode,
    statusMessage,
    errorDetail,
    userTranscript,
    aiTranscript,
    callDuration,
    formattedDuration: formatVoiceDuration(callDuration),
    micLevel,
    sessionTag,
    isMuted,
    setIsMuted,
    toggleMute: () => setIsMuted((p) => !p),
    audioEnabled,
    setAudioEnabled,
    toggleSpeaker: () => setAudioEnabled((p) => !p),
    isRecordingTurn,
    toggleAudioRecordingTurn,
    resumeAudioPlayback,
    startSession,
    endSession,
    sendTextToLive,
  };
}
