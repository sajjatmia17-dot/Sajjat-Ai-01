import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarCheck,
  Languages,
  Monitor,
  Users,
  Eye,
  RefreshCw,
  Lock,
  Sparkles,
  Camera,
  Mic,
  MicOff,
  VideoOff,
  AlertCircle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Play,
  Square,
  Send,
  SwitchCamera,
  Volume2,
  VolumeX,
  Upload,
  MonitorUp,
  MonitorOff,
  FileText,
  Brain,
  GraduationCap,
  ScanEye,
  Compass,
  Workflow,
  Palette,
  Code2,
  Library,
  LayoutDashboard,
  Plus,
  Trash2,
  Circle,
  AlertTriangle,
  ArrowLeft,
  Copy,
  Check,
} from "lucide-react";
import {
  SmartFeatureCategory,
  SmartFeatureConfig,
  SmartFeatureGlobalControls,
  SmartFeatureId,
} from "../types";
import {
  fetchPublicSmartFeaturesApi,
  checkSmartFeatureAccessApi,
  useSmartFeatureApi,
} from "../api";
import { formatPublicModelBrand, formatPublicProviderBrand } from "../utils/aiBranding";
import {
  loadAdvancedStore,
  updateAdvancedStore,
  makeLocalId,
  PlannerTaskItem,
} from "../utils/smartFeatureLocalStore";
import { AdvancedFeatureWorkspace } from "./smart-features/AdvancedFeatureWorkspaces";

interface SmartFeaturesUserPanelProps {
  isModalOpen: boolean;
  onOpenPermissionOnboarding?: () => void;
  onOpenImageGenerator?: () => void;
}

const FEATURE_ORDER: SmartFeatureId[] = [
  // A. Existing 5 Core Features
  "smart_daily_planner",
  "universal_translator",
  "screen_intelligence",
  "meeting_intelligence",
  "live_vision",
  // B. New 12 Advanced Features
  "smart_memory",
  "voice_command_center",
  "document_intelligence",
  "personal_tutor",
  "object_intelligence",
  "travel_companion",
  "workflow_automation",
  "creative_studio",
  "code_intelligence",
  "knowledge_hub",
  "live_conversation",
  "life_dashboard",
];

const CORE_FIVE_IDS: SmartFeatureId[] = [
  "smart_daily_planner",
  "universal_translator",
  "screen_intelligence",
  "meeting_intelligence",
  "live_vision",
];

const FEATURE_ICONS: Record<SmartFeatureId, React.ComponentType<{ className?: string }>> = {
  smart_daily_planner: CalendarCheck,
  universal_translator: Languages,
  screen_intelligence: Monitor,
  meeting_intelligence: Users,
  live_vision: Eye,
  smart_memory: Brain,
  voice_command_center: Mic,
  document_intelligence: FileText,
  personal_tutor: GraduationCap,
  object_intelligence: ScanEye,
  travel_companion: Compass,
  workflow_automation: Workflow,
  creative_studio: Palette,
  code_intelligence: Code2,
  knowledge_hub: Library,
  live_conversation: Languages,
  life_dashboard: LayoutDashboard,
};

const PROMPT_PLACEHOLDERS: Partial<Record<SmartFeatureId, string>> = {
  smart_daily_planner: "আজকের কাজের তালিকা লিখুন (যেমন: সকাল ৯টা পড়াশোনা, দুপুর ২টা মিটিং...)",
  universal_translator: "অনুবাদ করার জন্য টেক্সট লিখুন (অথবা নিচে ছবি আপলোড করে OCR করুন)...",
  screen_intelligence: "স্ক্রিন বা স্ক্রিনশট সম্পর্কে আপনার প্রশ্ন লিখুন...",
  meeting_intelligence: "মিটিংয়ের নোট বা আলোচনার মূল পয়েন্ট এখানে লিখুন বা ভয়েস ইনপুট চালু করুন...",
};

function captureVideoFrameBase64(video: HTMLVideoElement | null): string | null {
  if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return null;
  }
  const maxW = 960;
  const scale = Math.min(1, maxW / video.videoWidth);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
  return dataUrl.includes(",") ? dataUrl.split(",")[1] || null : null;
}

function getSpeechRecognitionCtor(): any {
  if (typeof window === "undefined") return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
}

export const SmartFeaturesUserPanel: React.FC<SmartFeaturesUserPanelProps> = ({
  isModalOpen,
  onOpenPermissionOnboarding,
  onOpenImageGenerator,
}) => {
  const [features, setFeatures] = useState<Record<SmartFeatureId, SmartFeatureConfig> | null>(null);
  const [globalControls, setGlobalControls] = useState<SmartFeatureGlobalControls | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<"all" | SmartFeatureCategory>("all");
  const [loading, setLoading] = useState(true);
  const [activeRunner, setActiveRunner] = useState<SmartFeatureId | null>(null);
  const [promptInput, setPromptInput] = useState("");
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [runOutput, setRunOutput] = useState<string | null>(null);
  const [okNotice, setOkNotice] = useState<string | null>(null);

  // Shared local Planner tasks (synced with Life Dashboard & Voice Command Center)
  const [plannerTasks, setPlannerTasks] = useState<PlannerTaskItem[]>(() => loadAdvancedStore().plannerTasks);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskPriority, setNewTaskPriority] = useState<"high" | "medium" | "low">("medium");
  const [newTaskTime, setNewTaskTime] = useState("");

  // Translator OCR image state
  const [translatorImg, setTranslatorImg] = useState<{
    base64: string;
    mimeType: "image/jpeg" | "image/png" | "image/webp";
    name: string;
  } | null>(null);

  // Read-only browser permission status indicators
  const [camPermState, setCamPermState] = useState<string>("prompt");
  const [micPermState, setMicPermState] = useState<string>("prompt");
  const [displayMediaSupported, setDisplayMediaSupported] = useState(false);

  // Voice output (TTS) state with Stop/Interrupt
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Live Vision state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const [visionActive, setVisionActive] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<"user" | "environment">("environment");
  const [consentCamera, setConsentCamera] = useState(false);
  const [consentMic, setConsentMic] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [visionQuestion, setVisionQuestion] = useState("");

  const workspaceTopRef = useRef<HTMLDivElement | null>(null);
  const [openingFeatureId, setOpeningFeatureId] = useState<SmartFeatureId | null>(null);
  const [screenVoiceGuidance, setScreenVoiceGuidance] = useState<boolean>(true);
  const [copiedOutput, setCopiedOutput] = useState<boolean>(false);

  // Screen Intelligence state
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const [screenActive, setScreenActive] = useState(false);
  const [uploadedShot, setUploadedShot] = useState<{
    dataUrl: string;
    base64: string;
    mimeType: "image/jpeg" | "image/png" | "image/webp";
    name: string;
  } | null>(null);

  // Meeting Intelligence state
  const [meetingConsent, setMeetingConsent] = useState(false);
  const [meetingNotes, setMeetingNotes] = useState("");
  const [meetingLang, setMeetingLang] = useState<"bn" | "en" | "both">("both");

  // Shared SpeechRecognition ref (for Live Vision voice question & Meeting voice input)
  const recognitionRef = useRef<any>(null);
  const [listeningTarget, setListeningTarget] = useState<"vision" | "meeting" | null>(null);

  const stopSpeaking = useCallback(() => {
    try {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
    setIsSpeaking(false);
  }, []);

  const speakText = useCallback(
    (text: string) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window) || !text.trim()) return;
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text.replace(/[*#`_]/g, "").slice(0, 700));
        utter.lang = /[\u0980-\u09FF]/.test(text) ? "bn-BD" : "en-US";
        utter.rate = 1.0;
        utter.onstart = () => setIsSpeaking(true);
        utter.onend = () => setIsSpeaking(false);
        utter.onerror = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utter);
      } catch {
        setIsSpeaking(false);
      }
    },
    []
  );

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setListeningTarget(null);
  }, []);

  const stopLiveVision = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setVisionActive(false);
    setSecondsLeft(0);
    stopListening();
    stopSpeaking();
  }, [stopListening, stopSpeaking]);

  const stopScreenShare = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = null;
    }
    setScreenActive(false);
  }, []);

  const cleanupAllSessions = useCallback(() => {
    stopLiveVision();
    stopScreenShare();
    stopListening();
    stopSpeaking();
  }, [stopLiveVision, stopScreenShare, stopListening, stopSpeaking]);

  const refreshPermissionStatuses = useCallback(async () => {
    if (typeof navigator === "undefined") return;
    setDisplayMediaSupported(Boolean(navigator.mediaDevices?.getDisplayMedia));
    if (!navigator.permissions?.query) return;
    try {
      const c = await navigator.permissions.query({ name: "camera" as PermissionName });
      setCamPermState(c.state);
    } catch {
      setCamPermState("prompt");
    }
    try {
      const m = await navigator.permissions.query({ name: "microphone" as PermissionName });
      setMicPermState(m.state);
    } catch {
      setMicPermState("prompt");
    }
  }, []);

  const loadFeatures = useCallback(async () => {
    setLoading(true);
    const res = await fetchPublicSmartFeaturesApi();
    if (res.success && res.features) {
      setFeatures(res.features);
      setGlobalControls(res.globalControls || null);
      const lv = res.features.live_vision?.liveVision;
      if (lv) {
        if (!lv.backCameraEnabled && lv.frontCameraEnabled) setCameraFacing("user");
        else if (lv.backCameraEnabled && !lv.frontCameraEnabled) setCameraFacing("environment");
      }
    }
    setPlannerTasks(loadAdvancedStore().plannerTasks);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (isModalOpen) {
      loadFeatures();
      refreshPermissionStatuses();
    } else {
      cleanupAllSessions();
    }
    return () => {
      cleanupAllSessions();
    };
  }, [isModalOpen, loadFeatures, refreshPermissionStatuses, cleanupAllSessions]);

  // Never leave Camera/Mic active in background on tab hide, and clean up all streams on unload.
  // Keep Screen Share alive across tab switches or OS file pickers; only stop on Stop button, Back/Close, modal close, unload, or browser track.onended.
  useEffect(() => {
    const onUnload = () => cleanupAllSessions();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        stopLiveVision();
        stopListening();
        stopSpeaking();
      }
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [cleanupAllSessions, stopLiveVision, stopListening, stopSpeaking]);

  const handleOpenRunner = async (feat: SmartFeatureConfig) => {
    setRunError(null);
    setRunOutput(null);
    setPromptInput("");
    setCopiedOutput(false);

    if (activeRunner === feat.id) {
      cleanupAllSessions();
      setActiveRunner(null);
      return;
    }

    const pausedGlobally = Boolean(
      globalControls?.globalKillSwitch || globalControls?.globalMaintenanceMode
    );
    if (pausedGlobally) {
      setRunError(
        globalControls?.globalMaintenanceMessage ||
          "সিস্টেম বর্তমানে Admin কর্তৃক সাময়িকভাবে বন্ধ (Maintenance/Kill Switch) রাখা হয়েছে।"
      );
      return;
    }
    if (!feat.enabled) {
      setRunError(`${feat.name} বর্তমানে Admin কর্তৃক বন্ধ রাখা হয়েছে।`);
      return;
    }
    if (feat.maintenanceMode || feat.status === "maintenance") {
      setRunError(`${feat.name} বর্তমানে Maintenance Mode-এ রয়েছে।`);
      return;
    }
    if (feat.status !== "available") {
      setRunError(
        feat.status === "coming_soon"
          ? `${feat.name} শীঘ্রই আসছে (Coming Soon)।`
          : `${feat.name} বর্তমানে উন্নয়নাধীন (In Development) অবস্থায় রয়েছে।`
      );
      return;
    }

    cleanupAllSessions();
    setOpeningFeatureId(feat.id);
    try {
      const check = await checkSmartFeatureAccessApi(feat.id);
      if (!check || !check.allowed) {
        setRunError(
          check?.reason || "Admin নীতিমালা বা সার্ভার সংযোগের কারণে ফিচারটি খোলা যায়নি।"
        );
        if (feat.id !== "screen_intelligence") {
          setActiveRunner(feat.id);
        } else {
          setActiveRunner(null);
          workspaceTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        return;
      }
      setActiveRunner(feat.id);
      if (feat.id === "screen_intelligence") {
        window.requestAnimationFrame(() => {
          workspaceTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }
    } catch {
      setRunError("সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে। অনুগ্রহ করে পুনরায় চেষ্টা করুন।");
    } finally {
      setOpeningFeatureId(null);
    }
  };

  // Start SpeechRecognition for Live Vision voice question or Meeting Notes voice input
  const startVoiceInput = (target: "vision" | "meeting") => {
    setRunError(null);
    if (target === "meeting" && !meetingConsent) {
      setRunError("ভয়েস ইনপুট চালুর আগে সংশ্লিষ্ট সকলের সম্মতির বক্সে টিক দিন।");
      return;
    }
    if (target === "vision") {
      const lv = features?.live_vision?.liveVision;
      if (lv && !lv.liveVoiceEnabled) {
        setRunError("Live Voice বর্তমানে Admin কর্তৃক বন্ধ আছে।");
        return;
      }
      if (lv?.requireMicrophonePermission && !consentMic) {
        setRunError("ভয়েস ব্যবহারের আগে Microphone অনুমতির বক্সে টিক দিন।");
        return;
      }
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setRunError("আপনার ব্রাউজারে Speech Recognition সমর্থিত নয়। অনুগ্রহ করে টাইপ করে ব্যবহার করুন।");
      return;
    }

    stopSpeaking();
    stopListening();
    try {
      const rec = new Ctor();
      rec.lang = "bn-BD";
      rec.interimResults = false;
      rec.continuous = target === "meeting";
      rec.onresult = (event: any) => {
        const idx = event.results.length - 1;
        const transcript = String(event.results[idx]?.[0]?.transcript || "").trim();
        if (!transcript) return;
        if (target === "vision") {
          setVisionQuestion(transcript);
          void analyzeLiveVisionFrame(transcript);
        } else {
          setMeetingNotes((prev) => (prev ? `${prev}\n${transcript}` : transcript));
        }
      };
      rec.onerror = (ev: any) => {
        setListeningTarget(null);
        if (ev?.error === "not-allowed") {
          setRunError("Chrome-এ Microphone অনুমতি প্রত্যাখ্যাত হয়েছে।");
        }
      };
      rec.onend = () => {
        setListeningTarget(null);
      };
      recognitionRef.current = rec;
      rec.start();
      setListeningTarget(target);
    } catch (err: any) {
      setRunError("Voice Input চালু করা যায়নি: " + (err?.message || "ত্রুটি"));
      setListeningTarget(null);
    }
  };

  // ==================== LIVE VISION ====================
  const startLiveVisionStream = async (facing: "user" | "environment") => {
    const lv = features?.live_vision?.liveVision;
    if (!lv) return;

    setRunError(null);
    setRunOutput(null);

    if (lv.requireCameraPermission && !consentCamera) {
      setRunError("Live Vision চালুর আগে Camera অনুমতির বক্সে টিক দিন।");
      return;
    }
    if (lv.requireMicrophonePermission && lv.liveVoiceEnabled && !consentMic) {
      setRunError("Live Voice সহ চালুর আগে Microphone অনুমতির বক্সে টিক দিন।");
      return;
    }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setRunError("HTTPS সংযোগসহ সমর্থিত Chrome ব্রাউজার প্রয়োজন।");
      return;
    }

    setRunning(true);
    const access = await checkSmartFeatureAccessApi("live_vision", {
      consentGiven: { camera: consentCamera, microphone: consentMic },
      cameraFacing: facing,
    });
    setRunning(false);
    if (!access || !access.allowed) {
      setRunError(access?.reason || "Admin নীতিমালা অনুযায়ী Live Vision বন্ধ আছে।");
      return;
    }

    try {
      stopLiveVision();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facing } },
        audio: lv.liveVoiceEnabled && consentMic,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraFacing(facing);
      setVisionActive(true);
      setSecondsLeft(lv.sessionDurationLimitSec);
      void refreshPermissionStatuses();

      timerRef.current = window.setInterval(() => {
        setSecondsLeft((prev) => {
          if (prev <= 1) {
            stopLiveVision();
            setRunOutput(`Session সময়সীমা (${lv.sessionDurationLimitSec} সেকেন্ড) শেষ হয়েছে।`);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (err: any) {
      setRunError(
        err?.name === "NotAllowedError"
          ? "Chrome Camera/Microphone অনুমতি প্রত্যাখ্যাত হয়েছে। Address Bar-এর Lock আইকন থেকে Allow করুন।"
          : "Camera চালু করা যায়নি: " + (err?.message || "ত্রুটি")
      );
    }
  };

  const handleSwitchCamera = async () => {
    const lv = features?.live_vision?.liveVision;
    if (!lv) return;
    const next: "user" | "environment" = cameraFacing === "user" ? "environment" : "user";
    if (next === "user" && !lv.frontCameraEnabled) {
      setRunError("Front Camera বর্তমানে Admin কর্তৃক বন্ধ রাখা হয়েছে।");
      return;
    }
    if (next === "environment" && !lv.backCameraEnabled) {
      setRunError("Back Camera বর্তমানে Admin কর্তৃক বন্ধ রাখা হয়েছে।");
      return;
    }
    await startLiveVisionStream(next);
  };

  const analyzeLiveVisionFrame = async (customQuestion?: string) => {
    const lv = features?.live_vision?.liveVision;
    if (!lv) return;
    if (!lv.realtimeVideoAnalysisEnabled) {
      setRunError("Real-Time Video Analysis বর্তমানে Admin কর্তৃক বন্ধ আছে।");
      return;
    }
    const frameBase64 = captureVideoFrameBase64(videoRef.current);
    if (!frameBase64) {
      setRunError("প্রথমে Live Vision ক্যামেরা চালু করুন।");
      return;
    }
    const q = (customQuestion ?? visionQuestion).trim();
    setRunning(true);
    setRunError(null);
    const res = await useSmartFeatureApi("live_vision", {
      prompt: q || "এই ক্যামেরা ফ্রেমে কী দেখা যাচ্ছে তা সংক্ষেপে বাংলায় বলুন।",
      imageBase64: frameBase64,
      imageMimeType: "image/jpeg",
      mode: "live_vision_frame",
      language: "bn",
      consentGiven: { camera: consentCamera, microphone: consentMic },
      cameraFacing,
    });
    setRunning(false);
    if (!res || !res.allowed || !res.success) {
      setRunError(res?.reason || "ভিডিও ফ্রেম বিশ্লেষণ সম্পন্ন করা যায়নি।");
      return;
    }
    const reply = res.resultText || "বিশ্লেষণ সম্পন্ন হয়েছে।";
    setRunOutput(reply);
    if (lv.aiVoiceGuidanceEnabled) {
      speakText(reply);
    }
  };

  // ==================== SCREEN INTELLIGENCE ====================
  const startScreenSharing = async () => {
    setRunError(null);
    if (!window.isSecureContext || !navigator.mediaDevices?.getDisplayMedia) {
      setRunError(
        "এই ব্রাউজারে (যেমন অনেক Android Chrome সংস্করণে) সরাসরি Screen Sharing API সমর্থিত নয়। নিচের 'Screenshot আপলোড করুন' বাটন ব্যবহার করে স্ক্রিনশট বিশ্লেষণ করুন।"
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      setUploadedShot(null);
      screenStreamRef.current = stream;
      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = stream;
        await screenVideoRef.current.play().catch(() => {});
      }
      setScreenActive(true);
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          stopScreenShare();
        };
      }
    } catch (err: any) {
      setRunError(
        err?.name === "NotAllowedError"
          ? "Screen Share অনুমতি বাতিল বা প্রত্যাখ্যাত হয়েছে। আপনি নিচের 'Screenshot আপলোড করুন' অপশনটিও ব্যবহার করতে পারেন।"
          : "Screen Share শুরু করা যায়নি: " + (err?.message || "ত্রুটি")
      );
    }
  };

  const handleScreenshotUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setRunError("অনুগ্রহ করে একটি সঠিক ইমেজ বা স্ক্রিনশট ফাইল নির্বাচন করুন।");
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setRunError("ছবির আকার ৬ MB-এর কম হতে হবে।");
      return;
    }
    stopScreenShare();
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] || "" : "";
      if (!base64) {
        setRunError("স্ক্রিনশটটি পড়া যায়নি। অনুগ্রহ করে অন্য একটি ছবি নির্বাচন করুন।");
        return;
      }
      const mimeType: "image/jpeg" | "image/png" | "image/webp" =
        file.type === "image/png"
          ? "image/png"
          : file.type === "image/webp"
          ? "image/webp"
          : "image/jpeg";
      setUploadedShot({ dataUrl, base64, mimeType, name: file.name });
      setRunError(null);
      setRunOutput(null);
    };
    reader.onerror = () => {
      setRunError("স্ক্রিনশট ফাইলটি লোড করা যায়নি।");
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyzeScreen = async () => {
    let base64: string | null = null;
    let mimeType: "image/jpeg" | "image/png" | "image/webp" = "image/jpeg";
    if (screenActive) {
      base64 = captureVideoFrameBase64(screenVideoRef.current);
      mimeType = "image/jpeg";
    } else if (uploadedShot) {
      base64 = uploadedShot.base64;
      mimeType = uploadedShot.mimeType;
    }
    if (!base64) {
      setRunError("প্রথমে Screen Share চালু করুন অথবা একটি Screenshot আপলোড করুন।");
      return;
    }
    setRunning(true);
    setRunError(null);
    setRunOutput(null);
    setCopiedOutput(false);
    try {
      const res = await useSmartFeatureApi("screen_intelligence", {
        prompt:
          promptInput.trim() ||
          "এই স্ক্রিনে কী দেখা যাচ্ছে এবং কীভাবে এগোনো উচিত তা স্পষ্ট বাংলায় ধাপে ধাপে বলুন।",
        imageBase64: base64,
        imageMimeType: mimeType,
        mode: "screen_analysis",
        language: "bn",
      });
      if (!res || !res.allowed || !res.success) {
        setRunError(res?.reason || "স্ক্রিন বিশ্লেষণ সম্পন্ন করা যায়নি।");
        return;
      }
      const reply = res.resultText || "বিশ্লেষণ সম্পন্ন হয়েছে।";
      setRunOutput(reply);
      if (screenVoiceGuidance) {
        speakText(reply);
      }
    } catch {
      setRunError("সার্ভারের সাথে সংযোগ বিচ্ছিন্ন হয়েছে। অনুগ্রহ করে পুনরায় চেষ্টা করুন।");
    } finally {
      setRunning(false);
    }
  };

  const handleCopyOutput = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedOutput(true);
      window.setTimeout(() => setCopiedOutput(false), 2000);
    } catch {
      setRunError("উত্তরটি কপি করা যায়নি।");
    }
  };

  // ==================== MEETING INTELLIGENCE ====================
  const handleGenerateMeetingSummary = async () => {
    if (!meetingConsent) {
      setRunError("মিটিং নোট বিশ্লেষণের আগে সংশ্লিষ্ট সকলের সম্মতির বক্সে টিক দিন।");
      return;
    }
    if (!meetingNotes.trim()) {
      setRunError("মিটিং নোট লিখুন অথবা Voice Input দিয়ে আলোচনার বিষয় যোগ করুন।");
      return;
    }
    stopListening();
    setRunning(true);
    setRunError(null);
    setRunOutput(null);
    const res = await useSmartFeatureApi("meeting_intelligence", {
      prompt: meetingNotes.trim(),
      mode: "meeting_summary",
      language: meetingLang,
      consentGiven: { microphone: true },
    });
    setRunning(false);
    if (!res || !res.allowed || !res.success) {
      setRunError(res?.reason || "মিটিং সারাংশ তৈরি করা যায়নি।");
      return;
    }
    setRunOutput(res.resultText || "মিটিং সারাংশ তৈরি হয়েছে।");
  };

  // ==================== PLANNER / TRANSLATOR ====================
  const handleAddPlannerTask = () => {
    if (!newTaskTitle.trim()) return;
    const next = updateAdvancedStore((prev) => ({
      ...prev,
      plannerTasks: [
        {
          id: makeLocalId("task"),
          title: newTaskTitle.trim(),
          priority: newTaskPriority,
          dueTime: newTaskTime.trim() || undefined,
          completed: false,
          createdAt: new Date().toISOString(),
        },
        ...prev.plannerTasks,
      ],
    }));
    setPlannerTasks(next.plannerTasks);
    setNewTaskTitle("");
    setNewTaskTime("");
  };

  const handleTogglePlannerTask = (taskId: string) => {
    const next = updateAdvancedStore((prev) => ({
      ...prev,
      plannerTasks: prev.plannerTasks.map((t) =>
        t.id === taskId ? { ...t, completed: !t.completed } : t
      ),
    }));
    setPlannerTasks(next.plannerTasks);
  };

  const handleDeletePlannerTask = (taskId: string) => {
    const next = updateAdvancedStore((prev) => ({
      ...prev,
      plannerTasks: prev.plannerTasks.filter((t) => t.id !== taskId),
    }));
    setPlannerTasks(next.plannerTasks);
  };

  const handleTranslatorImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setRunError("ছবির আকার ৬MB-এর কম হতে হবে।");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const mimeType: "image/jpeg" | "image/png" | "image/webp" =
        file.type === "image/png" ? "image/png" : file.type === "image/webp" ? "image/webp" : "image/jpeg";
      setTranslatorImg({ base64: dataUrl, mimeType, name: file.name });
      setRunError(null);
    };
    reader.readAsDataURL(file);
  };

  const handleExecuteTextFeature = async (id: SmartFeatureId) => {
    if (!promptInput.trim() && !(id === "universal_translator" && translatorImg)) {
      setRunError("অনুগ্রহ করে কিছু লিখুন অথবা অনুবাদের ছবি আপলোড করুন।");
      return;
    }
    setRunning(true);
    setRunError(null);
    setRunOutput(null);
    const res = await useSmartFeatureApi(id, {
      prompt:
        promptInput.trim() ||
        "এই ছবির লেখা শনাক্ত (OCR) করে বাংলা ও ইংরেজিতে অনুবাদ করো।",
      language: "bn",
      ...(id === "universal_translator" && translatorImg
        ? { imageBase64: translatorImg.base64, imageMimeType: translatorImg.mimeType }
        : {}),
    });
    setRunning(false);
    if (!res || !res.allowed || !res.success) {
      setRunError(res?.reason || "অনুরোধটি সম্পন্ন করা যায়নি।");
      return;
    }
    setRunOutput(res.resultText || "সম্পন্ন হয়েছে।");
  };

  const allVisibleFeatures = features
    ? FEATURE_ORDER.map((id) => features[id]).filter((f) => f && f.showInUserSettings)
    : [];

  const visibleFeatures = allVisibleFeatures.filter(
    (f) => categoryFilter === "all" || (f.category || (CORE_FIVE_IDS.includes(f.id) ? "core" : "productivity")) === categoryFilter
  );

  const globalPaused = Boolean(globalControls?.globalKillSwitch || globalControls?.globalMaintenanceMode);

  const screenFeature = features?.screen_intelligence;
  const isScreenLocked =
    !screenFeature ||
    globalPaused ||
    !screenFeature.enabled ||
    screenFeature.maintenanceMode ||
    screenFeature.status !== "available";
  const isDedicatedScreenWorkspaceOpen =
    activeRunner === "screen_intelligence" && Boolean(screenFeature) && !isScreenLocked;

  return (
    <div ref={workspaceTopRef} className="space-y-4">
      {/* Header Banner */}
      {!isDedicatedScreenWorkspaceOpen && (
        <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-indigo-500/15 text-indigo-400 shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white">
                Advanced AI Features ({allVisibleFeatures.length}/17)
              </p>
              <p className="text-[11px] text-slate-400">
                {formatPublicProviderBrand()} • Camera: {camPermState} • Mic: {micPermState}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {onOpenPermissionOnboarding && (
              <button
                type="button"
                onClick={onOpenPermissionOnboarding}
                className="px-2.5 py-1.5 rounded-xl bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 text-purple-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Permissions</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                loadFeatures();
                refreshPermissionStatuses();
              }}
              disabled={loading}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>রিফ্রেশ</span>
            </button>
          </div>
        </div>
      )}

      {/* Global Kill Switch / Maintenance Banner */}
      {globalPaused && (
        <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              {globalControls?.globalKillSwitch
                ? "জরুরি Kill Switch সক্রিয় আছে"
                : "Global Maintenance Mode চলছে"}
            </p>
            <p className="text-[11px] text-rose-200/90">
              {globalControls?.globalMaintenanceMessage ||
                "Login, Firebase ও চ্যাট হিস্ট্রি স্বাভাবিক আছে; কিছুক্ষণ পর Advanced AI Features আবার চালু হবে।"}
            </p>
          </div>
        </div>
      )}

      {okNotice && (
        <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{okNotice}</span>
        </div>
      )}

      {/* Top-level Error Banner when a blocked/locked feature is clicked before opening */}
      {runError && !activeRunner && (
        <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{runError}</span>
        </div>
      )}

      {/* Dedicated Full-View Screen Intelligence Workspace */}
      {isDedicatedScreenWorkspaceOpen && screenFeature ? (
        <div className="rounded-2xl border border-indigo-500/40 bg-slate-950/90 p-4 sm:p-5 space-y-4">
          {/* Screen Intelligence Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
            <div className="flex items-start gap-3 min-w-0">
              <div className="p-2.5 rounded-xl bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 shrink-0">
                <Monitor className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    Screen Intelligence
                  </h3>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 font-semibold">
                    {formatPublicModelBrand(screenFeature.aiModel)}
                  </span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${
                      screenActive
                        ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                        : uploadedShot
                        ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-300"
                        : "bg-slate-800 border-slate-700 text-slate-300"
                    }`}
                  >
                    {screenActive
                      ? "Screen Share সক্রিয়"
                      : uploadedShot
                      ? "Screenshot প্রস্তুত"
                      : "অপেক্ষমান"}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  স্ক্রিন শেয়ার অথবা স্ক্রিনশট আপলোড করে তাৎক্ষণিক AI বিশ্লেষণ ও দিকনির্দেশনা পান।
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !screenVoiceGuidance;
                  setScreenVoiceGuidance(next);
                  if (!next) stopSpeaking();
                }}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-[11px] font-semibold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                  screenVoiceGuidance
                    ? "bg-cyan-600/20 border-cyan-500/40 text-cyan-200"
                    : "bg-slate-900 border-slate-700 text-slate-400"
                }`}
              >
                {screenVoiceGuidance ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
                <span>Voice Guidance: {screenVoiceGuidance ? "ON" : "OFF"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  stopScreenShare();
                  stopSpeaking();
                  setRunError(null);
                  setRunOutput(null);
                  setActiveRunner(null);
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>বন্ধ করুন / সব ফিচার</span>
              </button>
            </div>
          </div>

          {/* Error Banner */}
          {runError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{runError}</span>
            </div>
          )}

          {/* Speaking Interrupt Banner */}
          {isSpeaking && (
            <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-between gap-2 text-xs text-cyan-200">
              <span className="flex items-center gap-1.5 font-semibold">
                <Volume2 className="w-4 h-4 animate-pulse" />
                <span>Sajjat Ai ভয়েস গাইডেন্স চলছে...</span>
              </span>
              <button
                type="button"
                onClick={stopSpeaking}
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <VolumeX className="w-3.5 h-3.5" />
                <span>থামান</span>
              </button>
            </div>
          )}

          {/* Browser / Android Chrome Compatibility Banner */}
          <div className="p-3 rounded-xl bg-indigo-950/30 border border-indigo-500/25 text-[11px] text-indigo-200/90 leading-relaxed">
            {displayMediaSupported ? (
              <span>
                আপনার ব্রাউজারে <strong>Screen Sharing</strong> এবং <strong>Screenshot Upload</strong> উভয়ই সমর্থিত। Screen Share বাটনে চাপ দিলে Chrome-এর নিজস্ব অনুমতি ও স্ক্রিন পিকার খুলবে।
              </span>
            ) : (
              <span>
                <strong>Android Chrome নির্দেশনা:</strong> মোবাইল Chrome ব্রাউজারের সীমাবদ্ধতার কারণে সরাসরি Live Screen Sharing API সমর্থিত নয়। অনুগ্রহ করে নিচের <strong>Screenshot আপলোড করুন</strong> বাটন ব্যবহার করে আপনার ফোনের যেকোনো স্ক্রিনশট বিশ্লেষণ করুন।
              </span>
            )}
          </div>

          {/* Primary Action Buttons */}
          <div className="flex flex-wrap gap-2.5">
            {!screenActive ? (
              <button
                type="button"
                onClick={startScreenSharing}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                <MonitorUp className="w-4 h-4" />
                <span>Screen Sharing শুরু করুন</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopScreenShare}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                <MonitorOff className="w-4 h-4" />
                <span>Stop Sharing (স্ক্রিন শেয়ার বন্ধ)</span>
              </button>
            )}

            <label className="min-h-[42px] px-4 py-2 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 text-cyan-200 text-xs font-bold flex items-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{uploadedShot ? "অন্য Screenshot দিন" : "Screenshot আপলোড করুন"}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleScreenshotUpload}
              />
            </label>

            {uploadedShot && !screenActive && (
              <button
                type="button"
                onClick={() => {
                  setUploadedShot(null);
                  setRunError(null);
                }}
                className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-rose-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Screenshot সরান</span>
              </button>
            )}
          </div>

          {/* Live Screen / Screenshot Preview Container */}
          <div className="rounded-2xl overflow-hidden bg-slate-900/90 border border-slate-800 min-h-[180px] max-h-72 flex flex-col items-center justify-center relative">
            <video
              ref={screenVideoRef}
              autoPlay
              playsInline
              muted
              className={`w-full max-h-72 object-contain ${screenActive ? "block" : "hidden"}`}
            />
            {!screenActive && uploadedShot && (
              <div className="w-full flex flex-col items-center">
                <img
                  src={uploadedShot.dataUrl}
                  alt="Uploaded screenshot preview"
                  className="w-full max-h-64 object-contain"
                />
                <div className="w-full px-3 py-1.5 bg-slate-950/90 border-t border-slate-800 text-[10px] text-slate-400 flex items-center justify-between gap-2">
                  <span className="truncate">ফাইল: {uploadedShot.name}</span>
                  <span className="text-emerald-400 shrink-0 font-semibold">প্রস্তুত</span>
                </div>
              </div>
            )}
            {!screenActive && !uploadedShot && (
              <div className="text-center text-slate-400 p-6 space-y-2">
                <Monitor className="w-8 h-8 mx-auto text-slate-600" />
                <p className="text-xs font-medium text-slate-300">
                  এখনো কোনো Screen বা Screenshot যুক্ত করা হয়নি
                </p>
                <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                  উপরের বাটন থেকে Screen Sharing চালু করুন অথবা ফোনের গ্যালারি থেকে একটি Screenshot আপলোড করুন।
                </p>
              </div>
            )}
          </div>

          {/* AI Question Input + Analyze Button */}
          <div className="space-y-2">
            <label className="block text-[11px] font-semibold text-slate-300">
              স্ক্রিন সম্পর্কে আপনার প্রশ্ন লিখুন (ঐচ্ছিক)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !running) {
                    void handleAnalyzeScreen();
                  }
                }}
                placeholder={PROMPT_PLACEHOLDERS.screen_intelligence}
                className="flex-1 min-h-[42px] bg-slate-900 border border-slate-700 focus:border-cyan-500 rounded-xl px-3.5 py-2 text-xs text-white outline-none"
              />
              <button
                type="button"
                disabled={running || (!screenActive && !uploadedShot)}
                onClick={handleAnalyzeScreen}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shrink-0"
              >
                <Sparkles className={`w-4 h-4 ${running ? "animate-spin" : ""}`} />
                <span>{running ? "AI বিশ্লেষণ চলছে..." : "Screen বিশ্লেষণ করুন"}</span>
              </button>
            </div>
          </div>

          {/* Real AI Output Card */}
          {runOutput && (
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-50 text-xs whitespace-pre-wrap leading-relaxed space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap border-b border-emerald-500/20 pb-2">
                <span className="flex items-center gap-1.5 text-emerald-300 font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{formatPublicModelBrand(screenFeature.aiModel)} বিশ্লেষণ</span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => (isSpeaking ? stopSpeaking() : speakText(runOutput))}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-cyan-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    {isSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    <span>{isSpeaking ? "ভয়েস থামান" : "শুনুন"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyOutput(runOutput)}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    {copiedOutput ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedOutput ? "কপি হয়েছে" : "কপি"}</span>
                  </button>
                </div>
              </div>
              <div>{runOutput}</div>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Category Filter Pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: "all", label: `সব (${allVisibleFeatures.length})` },
              { id: "core", label: "Core 5" },
              { id: "productivity", label: "Productivity" },
              { id: "media_vision", label: "Media & Vision" },
              { id: "learning_life", label: "Learning & Life" },
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id as any)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer transition-colors ${
                  categoryFilter === cat.id
                    ? "bg-cyan-600 text-white"
                    : "bg-slate-950 border border-slate-800 text-slate-400 hover:text-white"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {loading && !features ? (
            <div className="p-6 text-center text-xs text-slate-400 bg-slate-950/50 border border-slate-800 rounded-2xl">
              Advanced AI Features লোড হচ্ছে...
            </div>
          ) : visibleFeatures.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400 bg-slate-950/50 border border-slate-800 rounded-2xl">
              বর্তমানে এই ক্যাটাগরিতে কোনো ফিচার প্রদর্শনের জন্য অনুমোদিত নেই।
            </div>
          ) : (
            <div className="space-y-3">
              {visibleFeatures.map((feat) => {
            const IconComp = FEATURE_ICONS[feat.id] || Sparkles;
            const isCoreFeature = CORE_FIVE_IDS.includes(feat.id);
            const isLocked =
              globalPaused ||
              !feat.enabled ||
              feat.maintenanceMode ||
              feat.status !== "available" ||
              (feat.id === "live_vision" && feat.liveVision && !feat.liveVision.masterEnabled);
            const isOpenRunner = activeRunner === feat.id;

            const statusBadge = globalControls?.globalKillSwitch
              ? { text: "Kill Switch", cls: "bg-rose-500/20 border-rose-500/40 text-rose-300" }
              : globalControls?.globalMaintenanceMode
              ? { text: "Maintenance", cls: "bg-rose-500/15 border-rose-500/30 text-rose-300" }
              : !feat.enabled
              ? { text: "বন্ধ (Admin)", cls: "bg-rose-500/15 border-rose-500/30 text-rose-300" }
              : feat.maintenanceMode || feat.status === "maintenance"
              ? { text: "Maintenance", cls: "bg-rose-500/15 border-rose-500/30 text-rose-300" }
              : feat.status === "coming_soon"
              ? { text: "Coming Soon", cls: "bg-amber-500/15 border-amber-500/30 text-amber-300" }
              : feat.status === "in_development"
              ? { text: "In Development", cls: "bg-indigo-500/15 border-indigo-500/30 text-indigo-300" }
              : feat.id === "live_vision" && feat.liveVision && !feat.liveVision.masterEnabled
              ? { text: "Live Vision বন্ধ", cls: "bg-rose-500/15 border-rose-500/30 text-rose-300" }
              : { text: "Available", cls: "bg-emerald-500/15 border-emerald-500/30 text-emerald-300" };

            return (
              <div
                key={feat.id}
                className={`rounded-2xl border p-4 space-y-3 transition-all ${
                  isLocked
                    ? "bg-slate-950/50 border-slate-800/80 opacity-85"
                    : "bg-slate-950/80 border-slate-800 hover:border-indigo-500/40"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-indigo-400 shrink-0">
                      <IconComp className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h4 className="text-sm font-bold text-white">{feat.name}</h4>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${statusBadge.cls}`}>
                          {statusBadge.text}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${
                            feat.accessTier === "premium"
                              ? "bg-amber-500/15 border-amber-500/30 text-amber-300"
                              : "bg-cyan-500/10 border-cyan-500/25 text-cyan-300"
                          }`}
                        >
                          {feat.accessTier === "premium" ? "Premium" : "Free"}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500">v{feat.version}</span>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">{feat.description}</p>
                      <div className="flex items-center gap-2 flex-wrap text-[10px] text-slate-500 pt-0.5">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          দৈনিক সীমা: {feat.dailyUsageLimit === 0 ? "Unlimited" : `${feat.dailyUsageLimit} বার`}
                        </span>
                        <span>•</span>
                        <span className="flex items-center gap-1 text-indigo-300/90 font-medium">
                          <Sparkles className="w-3 h-3" />
                          {formatPublicModelBrand(feat.aiModel)}
                        </span>
                        <span>•</span>
                        <span className="text-slate-400">
                          Permission: {feat.allowedPermissions.join(", ") || "None"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={openingFeatureId === feat.id}
                    onClick={() => handleOpenRunner(feat)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors disabled:opacity-60 ${
                      isLocked
                        ? "bg-slate-800/80 text-slate-400 border border-slate-700"
                        : isOpenRunner
                        ? "bg-indigo-700 text-white"
                        : "bg-indigo-600 hover:bg-indigo-500 text-white"
                    }`}
                  >
                    {openingFeatureId === feat.id ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>খুলছে...</span>
                      </>
                    ) : isLocked ? (
                      <>
                        <Lock className="w-3.5 h-3.5" />
                        <span>{feat.status === "coming_soon" ? "Coming Soon" : "সীমিত"}</span>
                      </>
                    ) : isOpenRunner ? (
                      <span>বন্ধ করুন</span>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>ব্যবহার করুন</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Expanded Runner */}
                {isOpenRunner && (
                  <div className="pt-3 border-t border-slate-800 space-y-3 text-xs">
                    {runError && (
                      <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{runError}</span>
                      </div>
                    )}

                    {/* Speaking Indicator & Stop button */}
                    {isSpeaking && (
                      <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-between gap-2 text-cyan-200">
                        <span className="flex items-center gap-1.5 font-semibold">
                          <Volume2 className="w-4 h-4 animate-pulse" />
                          <span>Sajjat Ai কথা বলছে...</span>
                        </span>
                        <button
                          type="button"
                          onClick={stopSpeaking}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <VolumeX className="w-3.5 h-3.5" />
                          <span>থামান</span>
                        </button>
                      </div>
                    )}

                    {runOutput && (
                      <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-100 whitespace-pre-wrap leading-relaxed space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-emerald-300 font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Sajjat Ai উত্তর</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => (isSpeaking ? stopSpeaking() : speakText(runOutput))}
                            className="px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-700 text-cyan-300 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            {isSpeaking ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                            <span>{isSpeaking ? "থামান" : "শুনুন"}</span>
                          </button>
                        </div>
                        <div>{runOutput}</div>
                      </div>
                    )}

                    {/* New 12 Advanced Feature Workspaces */}
                    {!isCoreFeature && !isLocked && (
                      <AdvancedFeatureWorkspace
                        feature={feat}
                        isModalOpen={isModalOpen && isOpenRunner}
                        onNavigateFeature={(targetId) => {
                          const target = features?.[targetId];
                          if (target) handleOpenRunner(target);
                        }}
                        onOpenImageGenerator={onOpenImageGenerator}
                        onOpenPermissionOnboarding={onOpenPermissionOnboarding}
                        onStatusMessage={(type, text) => {
                          if (type === "err") {
                            setRunError(text);
                            setOkNotice(null);
                          } else {
                            setOkNotice(text);
                            setRunError(null);
                            setTimeout(() => setOkNotice((curr) => (curr === text ? null : curr)), 3500);
                          }
                        }}
                      />
                    )}

                    {/* 1 & 2: Planner (with persistent Task List) / Translator (with OCR upload) */}
                    {(feat.id === "smart_daily_planner" || feat.id === "universal_translator") &&
                      !isLocked && (
                        <div className="space-y-3">
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={promptInput}
                              onChange={(e) => setPromptInput(e.target.value)}
                              placeholder={PROMPT_PLACEHOLDERS[feat.id] || "লিখুন..."}
                              className="flex-1 bg-slate-900 border border-slate-800 focus:border-indigo-500 rounded-xl px-3 py-2 text-white outline-none"
                            />
                            <button
                              type="button"
                              disabled={running}
                              onClick={() => handleExecuteTextFeature(feat.id)}
                              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>{running ? "চলছে..." : "রান করুন"}</span>
                            </button>
                          </div>

                          {feat.id === "universal_translator" && (
                            <div className="flex items-center gap-2 flex-wrap">
                              <label className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-cyan-300 text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer">
                                <Camera className="w-3.5 h-3.5" />
                                <span>
                                  {translatorImg ? `নির্বাচিত: ${translatorImg.name}` : "ক্যামেরা / ছবির লেখা অনুবাদ (OCR)"}
                                </span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  capture="environment"
                                  onChange={handleTranslatorImageUpload}
                                  className="hidden"
                                />
                              </label>
                              {translatorImg && (
                                <button
                                  type="button"
                                  onClick={() => setTranslatorImg(null)}
                                  className="text-[10px] text-rose-300 cursor-pointer"
                                >
                                  ছবি সরান
                                </button>
                              )}
                            </div>
                          )}

                          {feat.id === "smart_daily_planner" && (
                            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-bold text-slate-200">আমার দৈনিক টাস্ক ও অগ্রগতি</span>
                                <span className="text-emerald-400 font-mono">
                                  {plannerTasks.filter((t) => t.completed).length}/{plannerTasks.length} সম্পন্ন
                                </span>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                <input
                                  value={newTaskTitle}
                                  onChange={(e) => setNewTaskTitle(e.target.value)}
                                  placeholder="নতুন কাজ..."
                                  className="sm:col-span-2 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-[11px]"
                                />
                                <input
                                  value={newTaskTime}
                                  onChange={(e) => setNewTaskTime(e.target.value)}
                                  placeholder="সময় (যেমন ৯:০০)"
                                  className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-[11px]"
                                />
                                <select
                                  value={newTaskPriority}
                                  onChange={(e) => setNewTaskPriority(e.target.value as any)}
                                  className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white text-[11px]"
                                >
                                  <option value="high">High</option>
                                  <option value="medium">Medium</option>
                                  <option value="low">Low</option>
                                </select>
                              </div>
                              <button
                                type="button"
                                onClick={handleAddPlannerTask}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>টাস্ক যোগ করুন</span>
                              </button>
                              <div className="space-y-1 max-h-36 overflow-y-auto">
                                {plannerTasks.map((t) => (
                                  <div
                                    key={t.id}
                                    className="flex items-center justify-between gap-2 py-1 border-b border-slate-900 text-[11px]"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => handleTogglePlannerTask(t.id)}
                                      className="flex items-center gap-2 text-left cursor-pointer min-w-0"
                                    >
                                      {t.completed ? (
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                      ) : (
                                        <Circle className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                      )}
                                      <span className={`truncate ${t.completed ? "line-through text-slate-500" : "text-slate-200"}`}>
                                        {t.title}
                                        {t.dueTime ? ` (${t.dueTime})` : ""}
                                      </span>
                                      <span
                                        className={`text-[9px] px-1.5 py-0.5 rounded font-semibold shrink-0 ${
                                          t.priority === "high"
                                            ? "bg-rose-500/20 text-rose-300"
                                            : t.priority === "low"
                                            ? "bg-slate-800 text-slate-400"
                                            : "bg-amber-500/20 text-amber-300"
                                        }`}
                                      >
                                        {t.priority}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeletePlannerTask(t.id)}
                                      className="text-rose-400 p-1 shrink-0 cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                    {/* 3: SCREEN INTELLIGENCE is rendered in dedicated full-view workspace above when active */}

                    {/* 4: MEETING INTELLIGENCE (Notes + Voice Input + Consent + Bilingual Summary) */}
                    {feat.id === "meeting_intelligence" && !isLocked && (
                      <div className="space-y-3 p-3.5 rounded-xl bg-amber-950/15 border border-amber-500/30">
                        <div className="p-2.5 rounded-lg bg-slate-950/70 border border-amber-500/20 text-[11px] text-amber-200/90 leading-relaxed">
                          <strong>গোপনীয়তা ও সম্মতি:</strong> Audio Recording ডিফল্টভাবে <strong>বন্ধ</strong> (কোনো অডিও সংরক্ষিত হয় না)। শুধু আপনার দেওয়া নোট/ট্রান্সক্রিপ্ট বিশ্লেষণ করে সারাংশ তৈরি করা হয়।
                        </div>

                        <label className="flex items-start gap-2 text-xs text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={meetingConsent}
                            onChange={(e) => setMeetingConsent(e.target.checked)}
                            className="mt-0.5 rounded accent-amber-500"
                          />
                          <span>
                            মিটিংয়ে উপস্থিত সকলের প্রয়োজনীয় সম্মতি নিয়েই আমি নোট/ভয়েস বিশ্লেষণ করছি।
                          </span>
                        </label>

                        <textarea
                          rows={4}
                          value={meetingNotes}
                          onChange={(e) => setMeetingNotes(e.target.value)}
                          placeholder={PROMPT_PLACEHOLDERS.meeting_intelligence}
                          className="w-full bg-slate-900 border border-slate-800 focus:border-amber-500 rounded-xl p-3 text-white outline-none"
                        />

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            {listeningTarget !== "meeting" ? (
                              <button
                                type="button"
                                onClick={() => startVoiceInput("meeting")}
                                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 font-semibold flex items-center gap-1.5 cursor-pointer"
                              >
                                <Mic className="w-4 h-4" />
                                <span>Voice Input</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={stopListening}
                                className="px-3 py-2 rounded-xl bg-rose-600 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                              >
                                <MicOff className="w-4 h-4" />
                                <span>শোনা বন্ধ করুন</span>
                              </button>
                            )}

                            <select
                              value={meetingLang}
                              onChange={(e) => setMeetingLang(e.target.value as "bn" | "en" | "both")}
                              className="bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-slate-200 outline-none"
                            >
                              <option value="both">বাংলা + English</option>
                              <option value="bn">শুধু বাংলা</option>
                              <option value="en">Only English</option>
                            </select>
                          </div>

                          <button
                            type="button"
                            disabled={running}
                            onClick={handleGenerateMeetingSummary}
                            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <FileText className="w-4 h-4" />
                            <span>{running ? "তৈরি হচ্ছে..." : "Summary ও Tasks তৈরি করুন"}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* 5: SAJJAT AI LIVE VISION (Real Camera + Frame Analysis + Voice Q&A + TTS) */}
                    {feat.id === "live_vision" && feat.liveVision && !isLocked && (
                      <div className="space-y-3 p-3.5 rounded-xl bg-purple-950/20 border border-purple-500/30">
                        <div className="flex flex-wrap gap-1.5 text-[10px]">
                          <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300">
                            Front Cam: {feat.liveVision.frontCameraEnabled ? "✓" : "✕"}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300">
                            Back Cam: {feat.liveVision.backCameraEnabled ? "✓" : "✕"}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300">
                            Live Voice: {feat.liveVision.liveVoiceEnabled ? "✓" : "✕"}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300">
                            AI Guidance: {feat.liveVision.aiVoiceGuidanceEnabled ? "✓" : "✕"}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300">
                            Video Analysis: {feat.liveVision.realtimeVideoAnalysisEnabled ? "✓" : "✕"}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300">
                            Limit: {feat.liveVision.sessionDurationLimitSec}s
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300">
                            Recording: {feat.liveVision.recordingAllowed ? "Allowed" : "Disabled"}
                          </span>
                        </div>

                        <p className="text-[11px] text-purple-200/90 leading-relaxed bg-slate-950/60 p-2.5 rounded-lg border border-purple-500/20">
                          <strong>গোপনীয়তা নীতি:</strong> {feat.liveVision.privacyPolicyText}
                        </p>

                        {/* Explicit User Consent Checkboxes */}
                        <div className="space-y-1.5">
                          {feat.liveVision.requireCameraPermission && (
                            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={consentCamera}
                                onChange={(e) => setConsentCamera(e.target.checked)}
                                className="rounded accent-purple-600"
                              />
                              <Camera className="w-3.5 h-3.5 text-cyan-400" />
                              <span>আমি Live Vision-এর জন্য Camera ব্যবহারের অনুমতি দিচ্ছি।</span>
                            </label>
                          )}
                          {feat.liveVision.requireMicrophonePermission && feat.liveVision.liveVoiceEnabled && (
                            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={consentMic}
                                onChange={(e) => setConsentMic(e.target.checked)}
                                className="rounded accent-purple-600"
                              />
                              <Mic className="w-3.5 h-3.5 text-indigo-400" />
                              <span>আমি Live Voice-এর জন্য Microphone ব্যবহারের অনুমতি দিচ্ছি।</span>
                            </label>
                          )}
                        </div>

                        {/* Live Camera Video Preview */}
                        <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-slate-800 aspect-video flex items-center justify-center">
                          <video
                            ref={videoRef}
                            playsInline
                            muted
                            className={`w-full h-full object-cover ${visionActive ? "block" : "hidden"}`}
                          />
                          {!visionActive && (
                            <div className="text-center text-slate-500 space-y-1 p-4">
                              <VideoOff className="w-6 h-6 mx-auto" />
                              <p className="text-[11px]">ক্যামেরা ও মাইক্রোফোন বর্তমানে বন্ধ আছে।</p>
                            </div>
                          )}
                          {visionActive && (
                            <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-2">
                              <span className="px-2 py-0.5 rounded-full bg-emerald-600/90 text-white text-[10px] font-bold">
                                🎥 Camera ({cameraFacing === "user" ? "Front" : "Rear"})
                                {feat.liveVision.liveVoiceEnabled && consentMic ? " • 🎙️ Mic" : ""}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-rose-600/90 text-white text-[10px] font-mono font-bold">
                                LIVE • {secondsLeft}s
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Camera Start / Switch / End Controls */}
                        <div className="flex flex-wrap gap-2">
                          {!visionActive ? (
                            <button
                              type="button"
                              disabled={running}
                              onClick={() => startLiveVisionStream(cameraFacing)}
                              className="flex-1 min-h-[40px] px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-2 cursor-pointer"
                            >
                              <Camera className="w-4 h-4" />
                              <span>{running ? "যাচাই হচ্ছে..." : "Live Vision চালু করুন"}</span>
                            </button>
                          ) : (
                            <>
                              {feat.liveVision.frontCameraEnabled && feat.liveVision.backCameraEnabled && (
                                <button
                                  type="button"
                                  onClick={handleSwitchCamera}
                                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1.5 cursor-pointer"
                                >
                                  <SwitchCamera className="w-4 h-4" />
                                  <span>ক্যামেরা বদলান</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={stopLiveVision}
                                className="flex-1 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center justify-center gap-2 cursor-pointer"
                              >
                                <Square className="w-4 h-4" />
                                <span>Camera বন্ধ ও Session End</span>
                              </button>
                            </>
                          )}
                        </div>

                        {/* Real-time Video Frame Analysis & Voice Q&A */}
                        {visionActive && (
                          <div className="space-y-2 pt-2 border-t border-purple-500/20">
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                value={visionQuestion}
                                onChange={(e) => setVisionQuestion(e.target.value)}
                                placeholder="ক্যামেরায় যা দেখা যাচ্ছে সে সম্পর্কে প্রশ্ন লিখুন বা কথা বলুন..."
                                className="flex-1 bg-slate-900 border border-slate-800 focus:border-purple-500 rounded-xl px-3 py-2 text-white outline-none"
                              />
                              <div className="flex gap-2">
                                {feat.liveVision.liveVoiceEnabled && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      listeningTarget === "vision"
                                        ? stopListening()
                                        : startVoiceInput("vision")
                                    }
                                    className={`px-3 py-2 rounded-xl font-bold flex items-center gap-1 cursor-pointer ${
                                      listeningTarget === "vision"
                                        ? "bg-rose-600 text-white"
                                        : "bg-slate-800 hover:bg-slate-700 text-cyan-300"
                                    }`}
                                    title="কথা বলুন"
                                  >
                                    {listeningTarget === "vision" ? (
                                      <MicOff className="w-4 h-4" />
                                    ) : (
                                      <Mic className="w-4 h-4" />
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={running}
                                  onClick={() => analyzeLiveVisionFrame()}
                                  className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                  <span>{running ? "বিশ্লেষণ..." : "Frame বিশ্লেষণ"}</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
        </>
      )}
    </div>
  );
};
