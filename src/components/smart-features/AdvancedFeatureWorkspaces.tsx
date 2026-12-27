import React, { useEffect, useRef, useState } from "react";
import {
  Brain,
  Mic,
  MicOff,
  FileText,
  GraduationCap,
  ScanEye,
  Compass,
  Workflow,
  Palette,
  Code2,
  Library,
  Languages,
  LayoutDashboard,
  Upload,
  Download,
  Trash2,
  Plus,
  CheckCircle2,
  Circle,
  AlertTriangle,
  Volume2,
  Square,
  Send,
  RefreshCw,
  ShieldCheck,
  ExternalLink,
  Copy,
  Check,
  Search,
  Sparkles,
  Camera,
} from "lucide-react";
import { SmartFeatureConfig, SmartFeatureId } from "../../types";
import { useSmartFeatureApi } from "../../api";
import {
  AdvancedLocalStoreData,
  loadAdvancedStore,
  updateAdvancedStore,
  makeLocalId,
  downloadTextFile,
} from "../../utils/smartFeatureLocalStore";
import { formatPublicModelBrand, formatPublicProviderBrand } from "../../utils/aiBranding";

interface AdvancedWorkspaceProps {
  feature: SmartFeatureConfig;
  isModalOpen: boolean;
  onNavigateFeature: (id: SmartFeatureId) => void;
  onOpenImageGenerator?: () => void;
  onOpenPermissionOnboarding?: () => void;
  onStatusMessage: (type: "ok" | "err", text: string) => void;
}

const getSpeechRecognitionCtor = (): any => {
  if (typeof window === "undefined") return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
};

function speakText(text: string, lang: "bn-BD" | "en-US" = "bn-BD", onEnd?: () => void): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.replace(/[*#_`]/g, "").slice(0, 1200));
    utter.lang = lang;
    utter.rate = 1;
    utter.onend = () => onEnd?.();
    utter.onerror = () => onEnd?.();
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    onEnd?.();
    return false;
  }
}

function stopSpeaking(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("ফাইল পড়া যায়নি।"));
    reader.readAsDataURL(file);
  });
}

export const AdvancedFeatureWorkspace: React.FC<AdvancedWorkspaceProps> = ({
  feature,
  isModalOpen,
  onNavigateFeature,
  onOpenImageGenerator,
  onOpenPermissionOnboarding,
  onStatusMessage,
}) => {
  const [store, setStore] = useState<AdvancedLocalStoreData>(() => loadAdvancedStore());
  const [busy, setBusy] = useState(false);
  const [outputText, setOutputText] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [copied, setCopied] = useState(false);

  // Common inputs
  const [prompt, setPrompt] = useState("");
  const [language, setLanguage] = useState<"bn" | "en" | "both">("bn");

  // Voice Recognition state
  const recRef = useRef<any>(null);
  const [listening, setListening] = useState(false);

  // Smart Memory state
  const [memLabel, setMemLabel] = useState("");
  const [memContent, setMemContent] = useState("");
  const [memSearch, setMemSearch] = useState("");
  const [editingMemId, setEditingMemId] = useState<string | null>(null);

  // Voice Command pending confirmation
  const [pendingAction, setPendingAction] = useState<{
    type: "task" | "navigate" | "workflow";
    label: string;
    targetId?: SmartFeatureId;
    text?: string;
  } | null>(null);

  // Document Intelligence state
  const [docFileName, setDocFileName] = useState("");
  const [docText, setDocText] = useState("");
  const [docBase64, setDocBase64] = useState("");
  const [docMime, setDocMime] = useState("");

  // Personal Tutor state
  const [tutorSubject, setTutorSubject] = useState("গণিত / বিজ্ঞান");
  const [tutorMode, setTutorMode] = useState<"explain" | "step" | "practice" | "quiz" | "plan">("explain");

  // Object Intelligence state
  const [objPreview, setObjPreview] = useState("");
  const [objMime, setObjMime] = useState<"image/jpeg" | "image/png" | "image/webp">("image/jpeg");

  // Travel Companion state
  const [travelDest, setTravelDest] = useState("");
  const [travelDays, setTravelDays] = useState("2");
  const [travelItemInput, setTravelItemInput] = useState("");

  // Workflow Automation state
  const [wfName, setWfName] = useState("");
  const [wfTrigger, setWfTrigger] = useState("প্রতিদিন সকাল ৯:০০ (ম্যানুয়াল নিশ্চিতকরণ)");
  const [wfAction, setWfAction] = useState("");
  const [wfConfirmPendingId, setWfConfirmPendingId] = useState<string | null>(null);

  // Creative Studio state
  const [creativeMode, setCreativeMode] = useState<
    "poster" | "logo" | "social" | "video_script" | "story" | "design_prompt"
  >("poster");

  // Code Intelligence state
  const [codeMode, setCodeMode] = useState<"explain" | "review" | "debug" | "generate" | "structure">("explain");
  const [codeInput, setCodeInput] = useState("");

  // Knowledge Hub state
  const [kbTitle, setKbTitle] = useState("");
  const [kbCategory, setKbCategory] = useState("সাধারণ");
  const [kbContent, setKbContent] = useState("");
  const [kbSearch, setKbSearch] = useState("");

  // Live Conversation state
  const [convConsent, setConvConsent] = useState(false);
  const [convDir, setConvDir] = useState<"bn_to_en" | "en_to_bn">("bn_to_en");
  const [transcript, setTranscript] = useState<
    Array<{ id: string; from: string; to: string; original: string; translated: string; time: string }>
  >([]);

  // Life Dashboard goals
  const [goalTitle, setGoalTitle] = useState("");

  const syncStore = (updater: (prev: AdvancedLocalStoreData) => AdvancedLocalStoreData) => {
    setStore(updateAdvancedStore(updater));
  };

  useEffect(() => {
    if (!isModalOpen) {
      stopSpeaking();
      setSpeaking(false);
      if (recRef.current) {
        try {
          recRef.current.stop();
        } catch {
          // ignore
        }
        recRef.current = null;
        setListening(false);
      }
    }
  }, [isModalOpen]);

  useEffect(() => {
    // Reload fresh store when switching feature tabs (e.g. Life Dashboard reads updates from Planner/Tutor/Memory)
    setStore(loadAdvancedStore());
    setOutputText("");
    setPrompt("");
    setPendingAction(null);
    stopSpeaking();
    setSpeaking(false);
    if (recRef.current) {
      try {
        recRef.current.stop();
      } catch {
        // ignore
      }
      recRef.current = null;
      setListening(false);
    }
  }, [feature.id]);

  const runAiCall = async (payload: Parameters<typeof useSmartFeatureApi>[1]): Promise<string | null> => {
    setBusy(true);
    setOutputText("");
    const res = await useSmartFeatureApi(feature.id, payload);
    setBusy(false);
    if (!res) {
      onStatusMessage("err", "সার্ভারের সাথে সংযোগ স্থাপন করা যায়নি। ইন্টারনেট চেক করুন।");
      return null;
    }
    if (!res.allowed || !res.success) {
      onStatusMessage("err", res.reason || "অনুরোধটি সম্পন্ন করা যায়নি।");
      return null;
    }
    const text = res.resultText || "";
    setOutputText(text);
    return text;
  };

  const handleCopy = (text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  const handleSpeak = (text: string, lang: "bn-BD" | "en-US" = "bn-BD") => {
    if (!text) return;
    setSpeaking(true);
    const ok = speakText(text, lang, () => setSpeaking(false));
    if (!ok) {
      setSpeaking(false);
      onStatusMessage("err", "এই ব্রাউজারে স্পিচ প্লেব্যাক সমর্থিত নয়।");
    }
  };

  const startVoiceCapture = (langCode: string, onText: (text: string) => void) => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      onStatusMessage("err", "এই ব্রাউজারে ভয়েস ইনপুট (SpeechRecognition) সমর্থিত নয়। Chrome ব্যবহার করুন।");
      return;
    }
    if (listening && recRef.current) {
      try {
        recRef.current.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = langCode;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event: any) => {
        const spoken = event?.results?.[0]?.[0]?.transcript?.trim() || "";
        if (spoken) onText(spoken);
      };
      rec.onerror = (ev: any) => {
        setListening(false);
        if (ev?.error === "not-allowed") {
          onStatusMessage("err", "মাইক্রোফোন অনুমতি দেওয়া হয়নি। Permissions বাটন থেকে Allow দিন।");
        } else {
          onStatusMessage("err", `ভয়েস ইনপুট ত্রুটি: ${ev?.error || "অজানা"}`);
        }
      };
      rec.onend = () => {
        setListening(false);
        recRef.current = null;
      };
      recRef.current = rec;
      setListening(true);
      rec.start();
    } catch (e: any) {
      setListening(false);
      onStatusMessage("err", e?.message || "ভয়েস ইনপুট চালু করা যায়নি।");
    }
  };

  const footerBrand = (
    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[10px] text-slate-400">
      <span className="font-semibold text-cyan-300">{formatPublicModelBrand(feature.aiModel)}</span>
      <span>{formatPublicProviderBrand(feature.apiProvider)}</span>
    </div>
  );

  const renderOutputBox = (title = "Sajjat Ai 3.8 Flash ফলাফল", downloadName?: string) => {
    if (!outputText) return null;
    return (
      <div className="rounded-2xl bg-slate-950/90 border border-slate-800 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[11px] font-bold text-cyan-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            {title}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => (speaking ? (stopSpeaking(), setSpeaking(false)) : handleSpeak(outputText, language === "en" ? "en-US" : "bn-BD"))}
              className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-200 flex items-center gap-1 cursor-pointer"
            >
              {speaking ? <Square className="w-3 h-3 text-rose-400" /> : <Volume2 className="w-3 h-3 text-cyan-300" />}
              <span>{speaking ? "থামান" : "শুনুন"}</span>
            </button>
            <button
              type="button"
              onClick={() => handleCopy(outputText)}
              className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-200 flex items-center gap-1 cursor-pointer"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? "কপি হয়েছে" : "কপি"}</span>
            </button>
            {downloadName && (
              <button
                type="button"
                onClick={() => downloadTextFile(downloadName, outputText)}
                className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] text-emerald-300 flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>ডাউনলোড</span>
              </button>
            )}
          </div>
        </div>
        <div className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed max-h-72 overflow-y-auto pr-1">
          {outputText}
        </div>
      </div>
    );
  };

  // =========================================================================
  // 6. SMART MEMORY
  // =========================================================================
  if (feature.id === "smart_memory") {
    const filteredMemories = store.memories.filter((m) =>
      `${m.label} ${m.content}`.toLowerCase().includes(memSearch.toLowerCase())
    );
    const saveMemory = () => {
      if (!memLabel.trim() || !memContent.trim()) {
        onStatusMessage("err", "লেবেল ও তথ্য দুটিই লিখুন।");
        return;
      }
      if (editingMemId) {
        syncStore((prev) => ({
          ...prev,
          memories: prev.memories.map((m) =>
            m.id === editingMemId
              ? { ...m, label: memLabel.trim(), content: memContent.trim(), updatedAt: new Date().toISOString() }
              : m
          ),
        }));
        setEditingMemId(null);
      } else {
        syncStore((prev) => ({
          ...prev,
          memories: [
            {
              id: makeLocalId("mem"),
              label: memLabel.trim(),
              content: memContent.trim(),
              approved: true,
              updatedAt: new Date().toISOString(),
            },
            ...prev.memories,
          ],
        }));
      }
      setMemLabel("");
      setMemContent("");
      onStatusMessage("ok", "অনুমোদিত স্মৃতি আপনার ডিভাইসে সংরক্ষিত হয়েছে।");
    };

    return (
      <div className="space-y-4">
        <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Brain className="w-4 h-4 text-purple-400" />
            <div className="text-xs">
              <p className="font-bold text-white">Memory Privacy Control</p>
              <p className="text-[11px] text-slate-400">শুধু আপনার অনুমোদিত তথ্যই এই ব্রাউজারে সংরক্ষিত থাকে।</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => syncStore((prev) => ({ ...prev, memoryEnabled: !prev.memoryEnabled }))}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer ${
              store.memoryEnabled ? "bg-emerald-600 text-white" : "bg-slate-800 text-slate-300"
            }`}
          >
            {store.memoryEnabled ? "Memory চালু" : "Memory বন্ধ"}
          </button>
        </div>

        <div className="space-y-2 p-3 rounded-2xl bg-slate-950/70 border border-slate-800">
          <input
            value={memLabel}
            onChange={(e) => setMemLabel(e.target.value)}
            placeholder="বিষয় (যেমন: পরীক্ষার তারিখ, পছন্দের ভাষা)"
            className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
          />
          <textarea
            value={memContent}
            onChange={(e) => setMemContent(e.target.value)}
            rows={2}
            placeholder="আপনি যা মনে রাখতে চান তা লিখুন..."
            className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={saveMemory}
              disabled={!store.memoryEnabled}
              className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{editingMemId ? "আপডেট করুন" : "অনুমোদনসহ সংরক্ষণ"}</span>
            </button>
            {editingMemId && (
              <button
                type="button"
                onClick={() => {
                  setEditingMemId(null);
                  setMemLabel("");
                  setMemContent("");
                }}
                className="px-3 py-2 rounded-xl bg-slate-800 text-xs text-slate-300 cursor-pointer"
              >
                বাতিল
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
              <input
                value={memSearch}
                onChange={(e) => setMemSearch(e.target.value)}
                placeholder="সংরক্ষিত স্মৃতি খুঁজুন..."
                className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
            </div>
            {store.memories.length > 0 && (
              <button
                type="button"
                onClick={() => syncStore((prev) => ({ ...prev, memories: [] }))}
                className="px-2.5 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-[11px] text-rose-300 cursor-pointer"
              >
                সব মুছুন
              </button>
            )}
          </div>
          <div className="space-y-1.5 max-h-44 overflow-y-auto">
            {filteredMemories.length === 0 ? (
              <p className="text-[11px] text-slate-500 text-center py-3">এখনো কোনো স্মৃতি সংরক্ষিত নেই।</p>
            ) : (
              filteredMemories.map((m) => (
                <div
                  key={m.id}
                  className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-purple-300">{m.label}</p>
                    <p className="text-[11px] text-slate-300 break-words">{m.content}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMemId(m.id);
                        setMemLabel(m.label);
                        setMemContent(m.content);
                      }}
                      className="px-2 py-1 rounded-lg bg-slate-800 text-[10px] text-slate-200 cursor-pointer"
                    >
                      সংশোধন
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        syncStore((prev) => ({ ...prev, memories: prev.memories.filter((x) => x.id !== m.id) }))
                      }
                      className="p-1.5 rounded-lg bg-rose-500/15 text-rose-300 cursor-pointer"
                      aria-label="Delete memory"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="flex gap-2">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="সংরক্ষিত স্মৃতি থেকে কী জানতে চান? (যেমন: আমার আসন্ন কাজ কী?)"
            className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
          />
          <button
            type="button"
            disabled={busy || !store.memoryEnabled}
            onClick={() => {
              const ctx = store.memories
                .filter((m) => m.approved)
                .map((m) => `- ${m.label}: ${m.content}`)
                .join("\n");
              runAiCall({
                prompt: `অনুমোদিত স্মৃতিসমূহ:\n${ctx || "(কোনো স্মৃতি নেই)"}\n\nপ্রশ্ন: ${prompt || "আমার সংরক্ষিত গুরুত্বপূর্ণ তথ্য সংক্ষেপে সাজিয়ে বলো।"}`,
                language: "bn",
              });
            }}
            className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>অনুসন্ধান</span>
          </button>
        </div>

        {renderOutputBox("Smart Memory ফলাফল")}
        {footerBrand}
      </div>
    );
  }

  // =========================================================================
  // 7. VOICE COMMAND CENTER
  // =========================================================================
  if (feature.id === "voice_command_center") {
    const parseAndStageCommand = async (rawCmd: string) => {
      const cmd = rawCmd.trim();
      if (!cmd) return;
      const lower = cmd.toLowerCase();

      if (lower.includes("live vision") || lower.includes("ক্যামেরা") || lower.includes("ভিশন")) {
        setPendingAction({ type: "navigate", label: "Sajjat Ai Live Vision খুলুন", targetId: "live_vision" });
      } else if (lower.includes("screen") || lower.includes("স্ক্রিন")) {
        setPendingAction({ type: "navigate", label: "Screen Intelligence খুলুন", targetId: "screen_intelligence" });
      } else if (lower.includes("meeting") || lower.includes("মিটিং")) {
        setPendingAction({ type: "navigate", label: "Meeting Intelligence খুলুন", targetId: "meeting_intelligence" });
      } else if (lower.includes("translate") || lower.includes("অনুবাদ")) {
        setPendingAction({ type: "navigate", label: "Universal Translator খুলুন", targetId: "universal_translator" });
      } else if (lower.includes("tutor") || lower.includes("পড়া") || lower.includes("টিউটর")) {
        setPendingAction({ type: "navigate", label: "Personal Tutor খুলুন", targetId: "personal_tutor" });
      } else if (lower.includes("dashboard") || lower.includes("ড্যাশবোর্ড")) {
        setPendingAction({ type: "navigate", label: "Life Dashboard খুলুন", targetId: "life_dashboard" });
      } else if (lower.includes("task") || lower.includes("টাস্ক") || lower.includes("reminder") || lower.includes("রিমাইন্ডার") || lower.includes("মনে করিয়ে")) {
        setPendingAction({ type: "task", label: `প্ল্যানারে যোগ করুন: "${cmd}"`, text: cmd });
      }

      const reply = await runAiCall({
        prompt: `ভয়েস কমান্ড: "${cmd}"\nসংক্ষেপে বাংলায় উত্তর দাও এবং কোনো গুরুত্বপূর্ণ অ্যাকশন হলে ব্যবহারকারীর নিশ্চিতকরণ চাইবে।`,
        language: "bn",
      });
      if (reply) handleSpeak(reply, "bn-BD");
    };

    const confirmPending = () => {
      if (!pendingAction) return;
      if (pendingAction.type === "navigate" && pendingAction.targetId) {
        onNavigateFeature(pendingAction.targetId);
      } else if (pendingAction.type === "task" && pendingAction.text) {
        syncStore((prev) => ({
          ...prev,
          plannerTasks: [
            {
              id: makeLocalId("task"),
              title: pendingAction.text!,
              priority: "medium",
              completed: false,
              createdAt: new Date().toISOString(),
            },
            ...prev.plannerTasks,
          ],
        }));
        onStatusMessage("ok", "কাজটি Smart Daily Planner-এ যোগ করা হয়েছে!");
      }
      setPendingAction(null);
    };

    return (
      <div className="space-y-4">
        <div className="p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 text-xs text-indigo-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0" />
            আপনার অনুমতি ছাড়া কোনো গুরুত্বপূর্ণ Action স্বয়ংক্রিয়ভাবে কার্যকর করা হবে না।
          </span>
          {onOpenPermissionOnboarding && (
            <button
              type="button"
              onClick={onOpenPermissionOnboarding}
              className="px-2.5 py-1 rounded-lg bg-indigo-600/30 border border-indigo-400/40 text-[10px] text-white shrink-0 cursor-pointer"
            >
              Permissions
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              startVoiceCapture("bn-BD", (text) => {
                setPrompt(text);
                parseAndStageCommand(text);
              })
            }
            className={`px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2 cursor-pointer ${
              listening ? "bg-rose-600 text-white animate-pulse" : "bg-indigo-600 hover:bg-indigo-500 text-white"
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span>{listening ? "শুনছি... থামান" : "ভয়েস কমান্ড বলুন"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPrompt("আজ বিকাল ৫টায় পড়াশোনার রিমাইন্ডার যোগ করো");
              parseAndStageCommand("আজ বিকাল ৫টায় পড়াশোনার রিমাইন্ডার যোগ করো");
            }}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-[11px] text-slate-300 cursor-pointer"
          >
            নমুনা: রিমাইন্ডার যোগ
          </button>
          <button
            type="button"
            onClick={() => onNavigateFeature("creative_studio")}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-[11px] text-cyan-300 cursor-pointer"
          >
            Creative Studio খুলুন
          </button>
        </div>

        <div className="flex gap-2">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="কমান্ড লিখুন (যেমন: Live Vision খোলো / টাস্ক যোগ করো)..."
            className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
          />
          <button
            type="button"
            disabled={busy || !prompt.trim()}
            onClick={() => parseAndStageCommand(prompt)}
            className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
          >
            {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : "চালান"}
          </button>
        </div>

        {pendingAction && (
          <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/40 flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs text-amber-200 font-semibold">
              নিশ্চিতকরণ প্রয়োজন: {pendingAction.label}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={confirmPending}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
              >
                হ্যাঁ, কার্যকর করুন
              </button>
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-[11px] cursor-pointer"
              >
                বাতিল
              </button>
            </div>
          </div>
        )}

        {renderOutputBox("Voice Command উত্তর")}
        {footerBrand}
      </div>
    );
  }

  // =========================================================================
  // 8. DOCUMENT INTELLIGENCE
  // =========================================================================
  if (feature.id === "document_intelligence") {
    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 7 * 1024 * 1024) {
        onStatusMessage("err", "ফাইলের আকার ৭MB-এর কম হতে হবে।");
        return;
      }
      setDocFileName(file.name);
      setDocMime(file.type || "application/octet-stream");
      try {
        if (file.type === "application/pdf" || file.type.startsWith("image/")) {
          const b64 = await fileToBase64(file);
          setDocBase64(b64);
          setDocText("");
          onStatusMessage("ok", `${file.name} আপলোড হয়েছে। এখন বিশ্লেষণ বাটনে চাপুন।`);
        } else {
          const text = await file.text();
          setDocText(text.slice(0, 12000));
          setDocBase64("");
          onStatusMessage("ok", `${file.name} থেকে লেখা পড়া হয়েছে।`);
        }
      } catch (err: any) {
        onStatusMessage("err", err?.message || "ফাইল পড়া যায়নি।");
      }
    };

    const analyzeDoc = () => {
      if (!docBase64 && !docText.trim() && !prompt.trim()) {
        onStatusMessage("err", "একটি PDF/ছবি/টেক্সট ফাইল আপলোড করুন অথবা প্রশ্ন লিখুন।");
        return;
      }
      const isPdf = docMime === "application/pdf" && Boolean(docBase64);
      const isImg = docMime.startsWith("image/") && Boolean(docBase64);
      runAiCall({
        prompt: docText
          ? `ডকুমেন্ট (${docFileName || "টেক্সট"}):\n${docText}\n\nনির্দেশনা/প্রশ্ন: ${prompt || "এই ডকুমেন্টের মূল সারাংশ, গুরুত্বপূর্ণ পয়েন্ট ও রিপোর্ট তৈরি করো।"}`
          : prompt || `এই ডকুমেন্ট (${docFileName}) বিশ্লেষণ করে সারাংশ, মূল তথ্য ও প্রশ্নোত্তর তৈরি করো।`,
        ...(isPdf ? { documentBase64: docBase64, documentMimeType: "application/pdf", fileName: docFileName } : {}),
        ...(isImg
          ? {
              imageBase64: docBase64,
              imageMimeType: (docMime === "image/png" || docMime === "image/webp" ? docMime : "image/jpeg"),
            }
          : {}),
        language,
      });
    };

    return (
      <div className="space-y-4">
        <div className="p-4 rounded-2xl bg-slate-950 border border-dashed border-cyan-500/40 text-center space-y-2">
          <FileText className="w-6 h-6 text-cyan-400 mx-auto" />
          <p className="text-xs text-slate-300">PDF, ছবি (OCR), TXT, MD বা CSV ফাইল আপলোড করুন (সর্বোচ্চ ৭MB)</p>
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>{docFileName ? `নির্বাচিত: ${docFileName}` : "ফাইল নির্বাচন করুন"}</span>
            <input
              type="file"
              accept="application/pdf,image/*,.txt,.md,.csv,.json"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as any)}
            className="px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
          >
            <option value="bn">বাংলা রিপোর্ট</option>
            <option value="en">English Report</option>
            <option value="both">বাংলা + English</option>
          </select>
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="প্রশ্ন লিখুন (খালি রাখলে পূর্ণ সারাংশ তৈরি হবে)..."
            className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
          />
          <button
            type="button"
            disabled={busy}
            onClick={analyzeDoc}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>বিশ্লেষণ করুন</span>
          </button>
        </div>

        {docText && (
          <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-400 max-h-24 overflow-y-auto">
            প্রিভিউ ({docFileName}): {docText.slice(0, 400)}
          </div>
        )}

        {renderOutputBox("Document Intelligence রিপোর্ট", `${(docFileName || "document").replace(/\.[^.]+$/, "")}-report.txt`)}
        {footerBrand}
      </div>
    );
  }

  // =========================================================================
  // 9. PERSONAL TUTOR
  // =========================================================================
  if (feature.id === "personal_tutor") {
    const startTutor = async () => {
      if (!prompt.trim()) {
        onStatusMessage("err", "কোন বিষয় বা প্রশ্নটি শিখতে চান তা লিখুন।");
        return;
      }
      const modeLabel =
        tutorMode === "step"
          ? "ধাপে ধাপে সমাধান"
          : tutorMode === "practice"
          ? "৫টি প্র্যাকটিস প্রশ্ন"
          : tutorMode === "quiz"
          ? "৫টি MCQ কুইজ (উত্তর একদম শেষে)"
          : tutorMode === "plan"
          ? "৭ দিনের Study Plan"
          : "সহজ বাংলায় ব্যাখ্যা ও উদাহরণ";

      const res = await runAiCall({
        prompt: `বিষয়: ${tutorSubject}\nমোড: ${modeLabel}\nশিক্ষার্থীর প্রশ্ন: ${prompt}`,
        language: "bn",
      });
      if (res) {
        syncStore((prev) => ({
          ...prev,
          tutorProgress: {
            sessionsCompleted: prev.tutorProgress.sessionsCompleted + 1,
            quizzesCompleted: prev.tutorProgress.quizzesCompleted + (tutorMode === "quiz" ? 1 : 0),
            lastTopic: prompt.slice(0, 60),
            updatedAt: new Date().toISOString(),
          },
        }));
      }
    };

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-base font-bold text-emerald-400">{store.tutorProgress.sessionsCompleted}</p>
            <p className="text-[10px] text-slate-400">সেশন সম্পন্ন</p>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-base font-bold text-cyan-400">{store.tutorProgress.quizzesCompleted}</p>
            <p className="text-[10px] text-slate-400">কুইজ সম্পন্ন</p>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-[11px] font-bold text-indigo-300 truncate">{store.tutorProgress.lastTopic || "—"}</p>
            <p className="text-[10px] text-slate-400">সর্বশেষ বিষয়</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            value={tutorSubject}
            onChange={(e) => setTutorSubject(e.target.value)}
            placeholder="বিষয় (যেমন: পদার্থবিজ্ঞান, ইংরেজি)"
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
          />
          <select
            value={tutorMode}
            onChange={(e) => setTutorMode(e.target.value as any)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
          >
            <option value="explain">সহজ ব্যাখ্যা</option>
            <option value="step">ধাপে ধাপে সমাধান</option>
            <option value="practice">প্র্যাকটিস প্রশ্ন</option>
            <option value="quiz">MCQ কুইজ</option>
            <option value="plan">Study Planner</option>
          </select>
        </div>

        <div className="flex gap-2">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="টপিক বা প্রশ্ন লিখুন..."
            className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
          />
          <button
            type="button"
            disabled={busy}
            onClick={startTutor}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <GraduationCap className="w-4 h-4" />}
            <span>শিখুন</span>
          </button>
        </div>

        {renderOutputBox("Personal Tutor গাইড")}
        {footerBrand}
      </div>
    );
  }

  // =========================================================================
  // 10. OBJECT INTELLIGENCE
  // =========================================================================
  if (feature.id === "object_intelligence") {
    const handleImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 6 * 1024 * 1024) {
        onStatusMessage("err", "ছবির আকার ৬MB-এর কম হতে হবে।");
        return;
      }
      const b64 = await fileToBase64(file);
      setObjPreview(b64);
      setObjMime(file.type === "image/png" || file.type === "image/webp" ? file.type : "image/jpeg");
    };

    return (
      <div className="space-y-4">
        <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          ছবি ঝাপসা বা অস্পষ্ট হলে AI অনুমান না করে অনিশ্চয়তা স্পষ্টভাবে জানাবে।
        </div>

        <div className="flex flex-wrap gap-2">
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer">
            <Camera className="w-4 h-4" />
            <span>ক্যামেরা দিয়ে ছবি তুলুন</span>
            <input type="file" accept="image/*" capture="environment" onChange={handleImage} className="hidden" />
          </label>
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>গ্যালারি থেকে আপলোড</span>
            <input type="file" accept="image/*" onChange={handleImage} className="hidden" />
          </label>
        </div>

        {objPreview && (
          <img
            src={objPreview}
            alt="Object preview"
            className="max-h-56 w-auto rounded-2xl border border-slate-700 mx-auto object-contain bg-black"
          />
        )}

        <div className="flex gap-2">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="প্রশ্ন (যেমন: এটি কী এবং কীভাবে ব্যবহার করে?)"
            className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
          />
          <button
            type="button"
            disabled={busy || !objPreview}
            onClick={() =>
              runAiCall({
                prompt: prompt || "ছবির বস্তু ও দৃশ্যমান লেখা শনাক্ত করো, ব্যবহার বলো এবং অনিশ্চিত হলে তা জানাও।",
                imageBase64: objPreview,
                imageMimeType: objMime,
                language: "bn",
              })
            }
            className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <ScanEye className="w-4 h-4" />}
            <span>শনাক্ত করুন</span>
          </button>
        </div>

        {renderOutputBox("Object Intelligence বিশ্লেষণ")}
        {footerBrand}
      </div>
    );
  }

  // =========================================================================
  // 11. TRAVEL COMPANION
  // =========================================================================
  if (feature.id === "travel_companion") {
    const destClean = travelDest.trim();
    const mapsUrl = destClean
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destClean)}`
      : "https://www.google.com/maps";

    const addChecklist = () => {
      if (!travelItemInput.trim()) return;
      syncStore((prev) => ({
        ...prev,
        travelChecklist: [
          { id: makeLocalId("trv"), destination: destClean || "সাধারণ", text: travelItemInput.trim(), done: false },
          ...prev.travelChecklist,
        ],
      }));
      setTravelItemInput("");
    };

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            value={travelDest}
            onChange={(e) => setTravelDest(e.target.value)}
            placeholder="গন্তব্য (যেমন: কক্সবাজার, সিলেট)"
            className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
          />
          <input
            type="number"
            min={1}
            max={30}
            value={travelDays}
            onChange={(e) => setTravelDays(e.target.value)}
            placeholder="দিন"
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || !destClean}
            onClick={() =>
              runAiCall({
                prompt: `গন্তব্য: ${destClean}, সময়কাল: ${travelDays} দিন। ${prompt || "বিস্তারিত ভ্রমণ পরিকল্পনা, রুট, দর্শনীয় স্থান, নিরাপত্তা পরামর্শ ও প্যাকিং চেকলিস্ট দাও। আজকের তারিখ ও তথ্যের উৎস যাচাইয়ের সতর্কতা উল্লেখ করো।"}`,
                language: "bn",
              })
            }
            className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Compass className="w-4 h-4" />}
            <span>ভ্রমণ পরিকল্পনা তৈরি</span>
          </button>
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-300 text-xs font-bold flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>ম্যাপে দেখুন</span>
          </a>
        </div>

        <div className="p-3 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2">
          <p className="text-[11px] font-bold text-slate-300">ভ্রমণ চেকলিস্ট</p>
          <div className="flex gap-2">
            <input
              value={travelItemInput}
              onChange={(e) => setTravelItemInput(e.target.value)}
              placeholder="প্রয়োজনীয় জিনিস যোগ করুন (যেমন: এনআইডি, পাওয়ার ব্যাংক)"
              className="flex-1 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
            />
            <button
              type="button"
              onClick={addChecklist}
              className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
            >
              যোগ
            </button>
          </div>
          <div className="space-y-1 max-h-36 overflow-y-auto">
            {store.travelChecklist.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2 text-xs py-1 border-b border-slate-900">
                <button
                  type="button"
                  onClick={() =>
                    syncStore((prev) => ({
                      ...prev,
                      travelChecklist: prev.travelChecklist.map((x) =>
                        x.id === item.id ? { ...x, done: !x.done } : x
                      ),
                    }))
                  }
                  className="flex items-center gap-2 text-left cursor-pointer"
                >
                  {item.done ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Circle className="w-3.5 h-3.5 text-slate-500" />
                  )}
                  <span className={item.done ? "line-through text-slate-500" : "text-slate-200"}>
                    {item.text} <span className="text-[10px] text-slate-500">({item.destination})</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    syncStore((prev) => ({
                      ...prev,
                      travelChecklist: prev.travelChecklist.filter((x) => x.id !== item.id),
                    }))
                  }
                  className="text-rose-400 p-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {renderOutputBox("Travel Companion গাইড", "travel-plan.txt")}
        {footerBrand}
      </div>
    );
  }

  // =========================================================================
  // 12. WORKFLOW AUTOMATION
  // =========================================================================
  if (feature.id === "workflow_automation") {
    const addWorkflow = () => {
      if (!wfName.trim() || !wfAction.trim()) {
        onStatusMessage("err", "Workflow-এর নাম ও করণীয় লিখুন।");
        return;
      }
      syncStore((prev) => ({
        ...prev,
        workflows: [
          {
            id: makeLocalId("wf"),
            name: wfName.trim(),
            triggerLabel: wfTrigger.trim() || "ম্যানুয়াল রান",
            actionSummary: wfAction.trim(),
            enabled: true,
            requiresConfirmation: true,
          },
          ...prev.workflows,
        ],
      }));
      setWfName("");
      setWfAction("");
      onStatusMessage("ok", "কাস্টম Workflow তৈরি হয়েছে।");
    };

    const runWorkflowConfirmed = (id: string) => {
      const wf = store.workflows.find((w) => w.id === id);
      if (!wf) return;
      const now = new Date().toLocaleString("bn-BD");
      syncStore((prev) => ({
        ...prev,
        workflows: prev.workflows.map((w) => (w.id === id ? { ...w, lastRunAt: now } : w)),
        workflowHistory: [
          { id: makeLocalId("wfh"), workflowName: wf.name, result: `নিশ্চিতকৃত: ${wf.actionSummary}`, ranAt: now },
          ...prev.workflowHistory.slice(0, 29),
        ],
      }));
      setWfConfirmPendingId(null);
      onStatusMessage("ok", `"${wf.name}" সফলভাবে চালানো ও হিস্ট্রিতে সেভ করা হয়েছে।`);
    };

    return (
      <div className="space-y-4">
        <div className="p-3 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2">
          <input
            value={wfName}
            onChange={(e) => setWfName(e.target.value)}
            placeholder="Workflow নাম (যেমন: রাতের রিভিউ)"
            className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              value={wfTrigger}
              onChange={(e) => setWfTrigger(e.target.value)}
              placeholder="সময় / Trigger"
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
            />
            <input
              value={wfAction}
              onChange={(e) => setWfAction(e.target.value)}
              placeholder="কী করবে?"
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
            />
          </div>
          <div className="flex gap-2 flex-wrap">
            <button
              type="button"
              onClick={addWorkflow}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Workflow যোগ করুন</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runAiCall({
                  prompt: `${wfName || wfAction || "ব্যক্তিগত দৈনিক কাজের"} জন্য একটি নিরাপদ, ইউজার-অনুমোদিত অটোমেশন ওয়ার্কফ্লো ডিজাইন করো।`,
                  language: "bn",
                })
              }
              className="px-3.5 py-2 rounded-xl bg-cyan-600/20 border border-cyan-500/30 text-cyan-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Workflow className="w-3.5 h-3.5" />
              <span>AI আইডিয়া নিন</span>
            </button>
          </div>
        </div>

        <div className="space-y-2 max-h-48 overflow-y-auto">
          {store.workflows.map((wf) => (
            <div key={wf.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-white">{wf.name}</p>
                  <p className="text-[10px] text-cyan-300">{wf.triggerLabel}</p>
                  <p className="text-[11px] text-slate-400">{wf.actionSummary}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      syncStore((prev) => ({
                        ...prev,
                        workflows: prev.workflows.map((w) => (w.id === wf.id ? { ...w, enabled: !w.enabled } : w)),
                      }))
                    }
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                      wf.enabled ? "bg-emerald-600 text-white" : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    {wf.enabled ? "চালু" : "বন্ধ"}
                  </button>
                  <button
                    type="button"
                    disabled={!wf.enabled}
                    onClick={() => setWfConfirmPendingId(wf.id)}
                    className="px-2 py-1 rounded-lg bg-indigo-600 disabled:opacity-40 text-white text-[10px] font-bold cursor-pointer"
                  >
                    রান
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      syncStore((prev) => ({
                        ...prev,
                        workflows: prev.workflows.filter((w) => w.id !== wf.id),
                      }))
                    }
                    className="p-1 text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {wfConfirmPendingId === wf.id && (
                <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-amber-200">আপনি কি নিশ্চিতভাবে এটি চালাতে চান?</span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => runWorkflowConfirmed(wf.id)}
                      className="px-2.5 py-1 rounded bg-emerald-600 text-white font-bold cursor-pointer"
                    >
                      নিশ্চিত
                    </button>
                    <button
                      type="button"
                      onClick={() => setWfConfirmPendingId(null)}
                      className="px-2.5 py-1 rounded bg-slate-800 text-slate-300 cursor-pointer"
                    >
                      না
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>

        {store.workflowHistory.length > 0 && (
          <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 max-h-28 overflow-y-auto space-y-1">
            <p className="text-[10px] font-bold text-slate-400">সাম্প্রতিক হিস্ট্রি</p>
            {store.workflowHistory.slice(0, 6).map((h) => (
              <p key={h.id} className="text-[10px] text-slate-300">
                • <strong>{h.workflowName}</strong> ({h.ranAt}) — {h.result}
              </p>
            ))}
          </div>
        )}

        {renderOutputBox("Workflow ডিজাইন পরামর্শ")}
        {footerBrand}
      </div>
    );
  }

  // =========================================================================
  // 13. CREATIVE STUDIO (Reuses existing ImageGeneratorModal!)
  // =========================================================================
  if (feature.id === "creative_studio") {
    return (
      <div className="space-y-4">
        {onOpenImageGenerator && (
          <div className="p-3.5 rounded-2xl bg-gradient-to-r from-purple-600/20 to-pink-600/20 border border-purple-500/40 flex items-center justify-between gap-3 flex-wrap">
            <div>
              <p className="text-xs font-bold text-white">AI Image Generator & Editor</p>
              <p className="text-[11px] text-purple-200">
                বিদ্যমান Image Studio খুলে ছবি তৈরি ও এডিট করুন (Duplicate নেই)।
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenImageGenerator}
              className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Palette className="w-4 h-4" />
              <span>Image Studio খুলুন</span>
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "poster", label: "Poster Design" },
            { id: "logo", label: "Logo Brief" },
            { id: "social", label: "Social Post" },
            { id: "video_script", label: "Video Script" },
            { id: "story", label: "Creative Writing" },
            { id: "design_prompt", label: "Design Prompt" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setCreativeMode(t.id as any)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer ${
                creativeMode === t.id
                  ? "bg-pink-600 text-white"
                  : "bg-slate-950 border border-slate-800 text-slate-300"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={3}
          placeholder="আপনার ধারণা লিখুন (যেমন: ঈদ অফারের জন্য একটি আধুনিক মোবাইল শপ পোস্টার)..."
          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
        />
        <button
          type="button"
          disabled={busy || !prompt.trim()}
          onClick={() =>
            runAiCall({
              prompt: `কাজ: ${creativeMode}\nআইডিয়া: ${prompt}\nএকটি পূর্ণাঙ্গ সৃজনশীল আউটপুট ও ব্যবহারযোগ্য Image Prompt দাও।`,
              language: "bn",
            })
          }
          className="px-4 py-2 rounded-xl bg-pink-600 hover:bg-pink-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          <span>তৈরি করুন</span>
        </button>

        {renderOutputBox("Creative Studio আউটপুট", "creative-draft.txt")}
        {footerBrand}
      </div>
    );
  }

  // =========================================================================
  // 14. CODE INTELLIGENCE
  // =========================================================================
  if (feature.id === "code_intelligence") {
    return (
      <div className="space-y-4">
        <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-[11px] text-cyan-200 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          গুরুত্বপূর্ণ কোড পরিবর্তনের আগে অবশ্যই Git commit বা Backup নিন।
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "explain", label: "ব্যাখ্যা" },
            { id: "review", label: "Review" },
            { id: "debug", label: "Debugging" },
            { id: "generate", label: "Code Generation" },
            { id: "structure", label: "Structure Analysis" },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setCodeMode(m.id as any)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer ${
                codeMode === m.id
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-950 border border-slate-800 text-slate-300"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <textarea
          value={codeInput}
          onChange={(e) => setCodeInput(e.target.value)}
          rows={5}
          placeholder="কোড, এরর মেসেজ অথবা প্রজেক্ট স্ট্রাকচার এখানে পেস্ট করুন..."
          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-cyan-200"
        />
        <div className="flex gap-2">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="অতিরিক্ত প্রশ্ন বা নির্দেশনা..."
            className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
          />
          <button
            type="button"
            disabled={busy || (!codeInput.trim() && !prompt.trim())}
            onClick={() =>
              runAiCall({
                prompt: `মোড: ${codeMode}\nনির্দেশনা: ${prompt || "বিস্তারিত বিশ্লেষণ ও নিরাপদ সমাধান দাও।"}\n\nকোড/তথ্য:\n${codeInput}`,
                language: "bn",
              })
            }
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Code2 className="w-4 h-4" />}
            <span>বিশ্লেষণ</span>
          </button>
        </div>

        {renderOutputBox("Code Intelligence ফলাফল", "code-analysis.md")}
        {footerBrand}
      </div>
    );
  }

  // =========================================================================
  // 15. KNOWLEDGE HUB
  // =========================================================================
  if (feature.id === "knowledge_hub") {
    const filteredDocs = store.knowledgeDocs.filter((d) =>
      `${d.title} ${d.category} ${d.content}`.toLowerCase().includes(kbSearch.toLowerCase())
    );
    const addKbDoc = () => {
      if (!kbTitle.trim() || !kbContent.trim()) {
        onStatusMessage("err", "শিরোনাম ও বিষয়বস্তু লিখুন।");
        return;
      }
      syncStore((prev) => ({
        ...prev,
        knowledgeDocs: [
          {
            id: makeLocalId("kb"),
            title: kbTitle.trim(),
            category: kbCategory.trim() || "সাধারণ",
            content: kbContent.trim().slice(0, 8000),
            sourceLabel: kbTitle.trim(),
            createdAt: new Date().toISOString(),
          },
          ...prev.knowledgeDocs,
        ],
      }));
      setKbTitle("");
      setKbContent("");
      onStatusMessage("ok", "নোটটি Knowledge Hub-এ সংরক্ষিত হয়েছে।");
    };
    const uploadKbText = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const text = await f.text();
      setKbTitle(f.name);
      setKbContent(text.slice(0, 8000));
    };

    return (
      <div className="space-y-4">
        <div className="p-3 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              value={kbTitle}
              onChange={(e) => setKbTitle(e.target.value)}
              placeholder="নোট/ডকুমেন্ট শিরোনাম"
              className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
            />
            <input
              value={kbCategory}
              onChange={(e) => setKbCategory(e.target.value)}
              placeholder="ক্যাটাগরি"
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
            />
          </div>
          <textarea
            value={kbContent}
            onChange={(e) => setKbContent(e.target.value)}
            rows={2}
            placeholder="নোট বা রেফারেন্স তথ্য লিখুন..."
            className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={addKbDoc}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>লাইব্রেরিতে যোগ করুন</span>
            </button>
            <label className="px-3.5 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>TXT/MD আমদানি</span>
              <input type="file" accept=".txt,.md,.csv" onChange={uploadKbText} className="hidden" />
            </label>
          </div>
        </div>

        <input
          value={kbSearch}
          onChange={(e) => setKbSearch(e.target.value)}
          placeholder="লাইব্রেরিতে খুঁজুন..."
          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
        />

        <div className="space-y-1.5 max-h-36 overflow-y-auto">
          {filteredDocs.length === 0 ? (
            <p className="text-[11px] text-slate-500 text-center py-2">লাইব্রেরি এখনো খালি।</p>
          ) : (
            filteredDocs.map((d) => (
              <div key={d.id} className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-cyan-300 truncate">
                    {d.title} <span className="text-[10px] text-slate-500">[{d.category}]</span>
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">{d.content}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    syncStore((prev) => ({ ...prev, knowledgeDocs: prev.knowledgeDocs.filter((x) => x.id !== d.id) }))
                  }
                  className="text-rose-400 p-1 shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="flex gap-2">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="আপনার লাইব্রেরির তথ্য থেকে প্রশ্ন করুন (উৎস উল্লেখসহ)..."
            className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
          />
          <button
            type="button"
            disabled={busy || !prompt.trim() || store.knowledgeDocs.length === 0}
            onClick={() => {
              const sources = store.knowledgeDocs
                .slice(0, 8)
                .map((d) => `[উৎস: ${d.title}]\n${d.content.slice(0, 1200)}`)
                .join("\n\n---\n\n");
              runAiCall({
                prompt: `ব্যক্তিগত লাইব্রেরির উৎসসমূহ:\n${sources}\n\nপ্রশ্ন: ${prompt}\nপ্রতিটি তথ্যের পাশে [উৎস: নাম] উল্লেখ করো।`,
                language: "bn",
              });
            }}
            className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Library className="w-4 h-4" />}
            <span>জিজ্ঞেস</span>
          </button>
        </div>

        {renderOutputBox("Knowledge Hub উত্তর (উৎসসহ)")}
        {footerBrand}
      </div>
    );
  }

  // =========================================================================
  // 16. LIVE CONVERSATION (Two-way live voice translation)
  // =========================================================================
  if (feature.id === "live_conversation") {
    const translateAndAppend = async (rawText: string) => {
      const text = rawText.trim();
      if (!text) return;
      if (!convConsent) {
        onStatusMessage("err", "কথোপকথনের আগে অংশগ্রহণকারীদের সম্মতি চেকবক্সে টিক দিন।");
        return;
      }
      const fromLabel = convDir === "bn_to_en" ? "বাংলা" : "English";
      const toLabel = convDir === "bn_to_en" ? "English" : "বাংলা";
      const reply = await runAiCall({
        prompt: `Translate the following ${fromLabel} spoken sentence into natural ${toLabel}. Output ONLY the translation:\n${text}`,
        language: convDir === "bn_to_en" ? "en" : "bn",
        consentGiven: { microphone: true },
      });
      if (reply) {
        setTranscript((prev) => [
          {
            id: makeLocalId("tr"),
            from: fromLabel,
            to: toLabel,
            original: text,
            translated: reply,
            time: new Date().toLocaleTimeString("bn-BD"),
          },
          ...prev,
        ]);
        handleSpeak(reply, convDir === "bn_to_en" ? "en-US" : "bn-BD");
      }
    };

    return (
      <div className="space-y-4">
        <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
          <p className="text-[11px] text-rose-300 font-semibold">
            Recording Default Disabled — কোনো অডিও রেকর্ড বা সংরক্ষণ করা হয় না।
          </p>
          <label className="flex items-start gap-2 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={convConsent}
              onChange={(e) => setConvConsent(e.target.checked)}
              className="mt-0.5 accent-emerald-500"
            />
            <span>উভয় অংশগ্রহণকারী লাইভ ভয়েস অনুবাদ ও ট্রান্সক্রিপ্টে সম্মত।</span>
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setConvDir("bn_to_en")}
            className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              convDir === "bn_to_en" ? "bg-indigo-600 text-white" : "bg-slate-950 border border-slate-800 text-slate-300"
            }`}
          >
            বাংলা → English
          </button>
          <button
            type="button"
            onClick={() => setConvDir("en_to_bn")}
            className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              convDir === "en_to_bn" ? "bg-indigo-600 text-white" : "bg-slate-950 border border-slate-800 text-slate-300"
            }`}
          >
            English → বাংলা
          </button>
          <button
            type="button"
            disabled={!convConsent}
            onClick={() =>
              startVoiceCapture(convDir === "bn_to_en" ? "bn-BD" : "en-US", (spoken) => {
                setPrompt(spoken);
                translateAndAppend(spoken);
              })
            }
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 ${
              listening ? "bg-rose-600 text-white animate-pulse" : "bg-emerald-600 hover:bg-emerald-500 text-white"
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span>{listening ? "থামান" : "বলুন ও অনুবাদ করুন"}</span>
          </button>
        </div>

        <div className="flex gap-2">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="অথবা এখানে লিখে অনুবাদ করুন..."
            className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
          />
          <button
            type="button"
            disabled={busy || !convConsent || !prompt.trim()}
            onClick={() => translateAndAppend(prompt)}
            className="px-4 py-2 rounded-xl bg-cyan-600 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Languages className="w-4 h-4" />
            <span>অনুবাদ</span>
          </button>
        </div>

        {transcript.length > 0 && (
          <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 max-h-56 overflow-y-auto space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-cyan-300">Live Transcript ({transcript.length})</span>
              <button
                type="button"
                onClick={() => setTranscript([])}
                className="text-[10px] text-rose-300 cursor-pointer"
              >
                পরিষ্কার করুন
              </button>
            </div>
            {transcript.map((item) => (
              <div key={item.id} className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-xs space-y-0.5">
                <p className="text-[10px] text-slate-500">
                  {item.from} → {item.to} • {item.time}
                </p>
                <p className="text-slate-300">{item.original}</p>
                <p className="text-emerald-300 font-semibold">{item.translated}</p>
              </div>
            ))}
          </div>
        )}

        {footerBrand}
      </div>
    );
  }

  // =========================================================================
  // 17. LIFE DASHBOARD (Aggregates real user data across features!)
  // =========================================================================
  const totalTasks = store.plannerTasks.length;
  const doneTasks = store.plannerTasks.filter((t) => t.completed).length;
  const pctTasks = totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0;

  const addGoal = () => {
    if (!goalTitle.trim()) return;
    syncStore((prev) => ({
      ...prev,
      personalGoals: [{ id: makeLocalId("goal"), title: goalTitle.trim(), progress: 0 }, ...prev.personalGoals],
    }));
    setGoalTitle("");
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-slate-950 border border-slate-800">
        <span className="text-xs font-bold text-white flex items-center gap-2">
          <LayoutDashboard className="w-4 h-4 text-cyan-400" />
          দৈনিক ও সাপ্তাহিক ব্যক্তিগত ড্যাশবোর্ড
        </span>
        <button
          type="button"
          onClick={() => syncStore((prev) => ({ ...prev, dashboardPrivate: !prev.dashboardPrivate }))}
          className="px-2.5 py-1 rounded-lg bg-slate-800 text-[10px] text-slate-200 cursor-pointer"
        >
          {store.dashboardPrivate ? "সংখ্যা লুকানো আছে (দেখান)" : "প্রাইভেসি: লুকান"}
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
        <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800">
          <p className="text-lg font-bold text-emerald-400">{store.dashboardPrivate ? "••" : `${doneTasks}/${totalTasks}`}</p>
          <p className="text-[10px] text-slate-400">Planner কাজ ({pctTasks}%)</p>
        </div>
        <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800">
          <p className="text-lg font-bold text-cyan-400">{store.dashboardPrivate ? "••" : store.tutorProgress.sessionsCompleted}</p>
          <p className="text-[10px] text-slate-400">Study সেশন</p>
        </div>
        <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800">
          <p className="text-lg font-bold text-purple-400">{store.dashboardPrivate ? "••" : store.memories.length}</p>
          <p className="text-[10px] text-slate-400">অনুমোদিত স্মৃতি</p>
        </div>
        <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800">
          <p className="text-lg font-bold text-amber-400">{store.dashboardPrivate ? "••" : store.knowledgeDocs.length}</p>
          <p className="text-[10px] text-slate-400">Knowledge নোট</p>
        </div>
      </div>

      <div className="p-3 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2">
        <p className="text-xs font-bold text-slate-200">ব্যক্তিগত লক্ষ্য (Personal Goals)</p>
        <div className="flex gap-2">
          <input
            value={goalTitle}
            onChange={(e) => setGoalTitle(e.target.value)}
            placeholder="নতুন লক্ষ্য লিখুন..."
            className="flex-1 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
          />
          <button
            type="button"
            onClick={addGoal}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
          >
            যোগ
          </button>
        </div>
        <div className="space-y-2 max-h-40 overflow-y-auto">
          {store.personalGoals.map((g) => (
            <div key={g.id} className="space-y-1 p-2 rounded-xl bg-slate-900 border border-slate-800">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-200 font-semibold">{g.title}</span>
                <div className="flex items-center gap-2">
                  <span className="text-cyan-300 font-mono">{g.progress}%</span>
                  <button
                    type="button"
                    onClick={() =>
                      syncStore((prev) => ({ ...prev, personalGoals: prev.personalGoals.filter((x) => x.id !== g.id) }))
                    }
                    className="text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={g.progress}
                onChange={(e) =>
                  syncStore((prev) => ({
                    ...prev,
                    personalGoals: prev.personalGoals.map((x) =>
                      x.id === g.id ? { ...x, progress: Number(e.target.value) } : x
                    ),
                  }))
                }
                className="w-full accent-cyan-500"
              />
            </div>
          ))}
        </div>
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={() => {
          const snapshot = `
- Planner কাজ: সম্পন্ন ${doneTasks}/${totalTasks} (${pctTasks}%)
- Tutor সেশন: ${store.tutorProgress.sessionsCompleted}, কুইজ: ${store.tutorProgress.quizzesCompleted}, সর্বশেষ বিষয়: ${store.tutorProgress.lastTopic || "নেই"}
- Smart Memory: ${store.memories.length}টি অনুমোদিত তথ্য
- Knowledge Hub: ${store.knowledgeDocs.length}টি নোট
- Travel Checklist: ${store.travelChecklist.filter((x) => x.done).length}/${store.travelChecklist.length}
- Workflows: ${store.workflows.filter((w) => w.enabled).length}টি সক্রিয়, হিস্ট্রি: ${store.workflowHistory.length}টি
- Goals: ${store.personalGoals.map((g) => `${g.title} (${g.progress}%)`).join(", ") || "কোনো লক্ষ্য নেই"}
          `.trim();
          runAiCall({
            prompt: `আমার ব্যক্তিগত ড্যাশবোর্ড স্ন্যাপশট:\n${snapshot}\n\nএকটি উৎসাহমূলক ও বাস্তবসম্মত সাপ্তাহিক রিপোর্ট ও আগামী সপ্তাহের ৩টি পদক্ষেপ তৈরি করো।`,
            language: "bn",
          });
        }}
        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
      >
        {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
        <span>সাপ্তাহিক AI রিপোর্ট তৈরি করুন</span>
      </button>

      {renderOutputBox("Life Dashboard সাপ্তাহিক রিপোর্ট", "weekly-life-report.txt")}
      {footerBrand}
    </div>
  );
};
