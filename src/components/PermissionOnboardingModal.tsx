import React, { useCallback, useEffect, useState } from "react";
import {
  Camera,
  Mic,
  ShieldCheck,
  RefreshCw,
  HelpCircle,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ArrowRight,
  Lock,
} from "lucide-react";

type PermStatus = "granted" | "denied" | "prompt" | "unavailable" | "checking";

interface PermissionOnboardingModalProps {
  isOpen: boolean;
  onContinue: () => void;
}

export const PERMISSION_ONBOARDING_KEY = "sajjat_media_onboarding_seen_v1";

function statusBadge(status: PermStatus) {
  switch (status) {
    case "granted":
      return {
        label: "অনুমোদিত",
        cls: "bg-emerald-500/15 border-emerald-500/30 text-emerald-300",
        icon: CheckCircle2,
      };
    case "denied":
      return {
        label: "বন্ধ (Denied)",
        cls: "bg-rose-500/15 border-rose-500/30 text-rose-300",
        icon: XCircle,
      };
    case "unavailable":
      return {
        label: "অনুপলব্ধ",
        cls: "bg-amber-500/15 border-amber-500/30 text-amber-300",
        icon: AlertTriangle,
      };
    case "checking":
      return {
        label: "যাচাই হচ্ছে...",
        cls: "bg-slate-800 border-slate-700 text-slate-300",
        icon: RefreshCw,
      };
    default:
      return {
        label: "অনুমতি প্রয়োজন",
        cls: "bg-indigo-500/15 border-indigo-500/30 text-indigo-300",
        icon: Lock,
      };
  }
}

export const PermissionOnboardingModal: React.FC<PermissionOnboardingModalProps> = ({
  isOpen,
  onContinue,
}) => {
  const [cameraStatus, setCameraStatus] = useState<PermStatus>("prompt");
  const [micStatus, setMicStatus] = useState<PermStatus>("prompt");
  const [requesting, setRequesting] = useState(false);
  const [showSettingsGuide, setShowSettingsGuide] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "warn" | "err"; text: string } | null>(
    null
  );

  const isSecure = typeof window !== "undefined" ? window.isSecureContext : true;
  const hasMediaDevices =
    typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

  // Read-only Permissions API check (NEVER treated as a permission request!)
  const checkPermissionsStatus = useCallback(async () => {
    if (!hasMediaDevices) {
      setCameraStatus("unavailable");
      setMicStatus("unavailable");
      setFeedback({
        type: "err",
        text: "এই ব্রাউজার বা HTTP সংযোগে Camera ও Microphone API পাওয়া যায়নি। HTTPS সংযোগে Chrome ব্যবহার করুন।",
      });
      return;
    }

    setCameraStatus("checking");
    setMicStatus("checking");

    const queryOne = async (name: "camera" | "microphone"): Promise<PermStatus> => {
      try {
        if (!navigator.permissions?.query) return "prompt";
        const res = await navigator.permissions.query({ name: name as PermissionName });
        if (res.state === "granted" || res.state === "denied" || res.state === "prompt") {
          return res.state;
        }
        return "prompt";
      } catch {
        return "prompt";
      }
    };

    const [cam, mic] = await Promise.all([queryOne("camera"), queryOne("microphone")]);
    setCameraStatus(cam);
    setMicStatus(mic);

    if (cam === "granted" && mic === "granted") {
      setFeedback({
        type: "ok",
        text: "Camera এবং Microphone দুটি অনুমতিই চালু আছে। আপনি এখন Live Vision ও Live Voice ব্যবহার করতে পারবেন।",
      });
    } else if (cam === "denied" || mic === "denied") {
      setFeedback({
        type: "err",
        text: "এক বা একাধিক অনুমতি Chrome-এ বন্ধ করা আছে। 'Settings নির্দেশনা' দেখে Allow করুন অথবা অনুমতি ছাড়াই অন্য ফিচার ব্যবহার করুন।",
      });
    } else {
      setFeedback(null);
    }
  }, [hasMediaDevices]);

  useEffect(() => {
    if (isOpen) {
      checkPermissionsStatus();
    }
  }, [isOpen, checkPermissionsStatus]);

  // Real native Chrome permission request triggered ONLY by explicit user button click
  const handleRequestPermissions = async () => {
    if (!isSecure) {
      setFeedback({
        type: "err",
        text: "নিরাপদ HTTPS সংযোগ ছাড়া Chrome Camera বা Microphone অনুমতি দেয় না। অনুগ্রহ করে https:// লিংক থেকে খুলুন।",
      });
      return;
    }
    if (!hasMediaDevices) {
      setCameraStatus("unavailable");
      setMicStatus("unavailable");
      setFeedback({
        type: "err",
        text: "আপনার ডিভাইস বা ব্রাউজারে Camera/Microphone অ্যাক্সেস সমর্থিত নয়।",
      });
      return;
    }

    setRequesting(true);
    setFeedback(null);
    let camGranted = false;
    let micGranted = false;

    try {
      // Request both simultaneously via Chrome's native permission prompt
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      // Immediately release hardware tracks — never keep camera/mic silently active in background!
      stream.getTracks().forEach((track) => track.stop());
      camGranted = true;
      micGranted = true;
    } catch (bothErr: any) {
      const name = bothErr?.name || "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        // Check individually in case user allowed only one
        try {
          const camStream = await navigator.mediaDevices.getUserMedia({ video: true });
          camStream.getTracks().forEach((t) => t.stop());
          camGranted = true;
        } catch {
          camGranted = false;
        }
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          micStream.getTracks().forEach((t) => t.stop());
          micGranted = true;
        } catch {
          micGranted = false;
        }
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setCameraStatus("unavailable");
        setMicStatus("unavailable");
        setFeedback({
          type: "err",
          text: "এই ডিভাইসে কোনো Camera বা Microphone পাওয়া যায়নি। অন্য ফিচারগুলো স্বাভাবিকভাবে ব্যবহার করতে পারবেন।",
        });
        setRequesting(false);
        return;
      } else if (name === "NotReadableError" || name === "TrackStartError") {
        setFeedback({
          type: "warn",
          text: "Camera বা Microphone অন্য কোনো অ্যাপ ব্যবহার করছে। সেটি বন্ধ করে আবার চেষ্টা করুন।",
        });
        setRequesting(false);
        return;
      } else {
        setFeedback({
          type: "err",
          text: `অনুমতি নেওয়া যায়নি: ${bothErr?.message || "অজানা ত্রুটি"}।`,
        });
        setRequesting(false);
        return;
      }
    }

    setCameraStatus(camGranted ? "granted" : "denied");
    setMicStatus(micGranted ? "granted" : "denied");
    setRequesting(false);

    if (camGranted && micGranted) {
      setFeedback({
        type: "ok",
        text: "সফল! Chrome Camera ও Microphone অনুমতি পাওয়া গেছে। কোনো ভিডিও বা অডিও এখন চালু নেই—প্রয়োজন হলেই চালু হবে।",
      });
    } else if (!camGranted && !micGranted) {
      setFeedback({
        type: "err",
        text: "Camera ও Microphone অনুমতি প্রত্যাখ্যাত হয়েছে। তবে আপনি অ্যাপের চ্যাট ও অন্যান্য ফিচার স্বাভাবিকভাবে ব্যবহার করতে পারবেন।",
      });
    } else {
      setFeedback({
        type: "warn",
        text: `${camGranted ? "Camera অনুমোদিত" : "Camera বন্ধ"}, ${
          micGranted ? "Microphone অনুমোদিত" : "Microphone বন্ধ"
        }। বন্ধ থাকা অনুমতি Chrome Settings থেকে Allow করতে পারেন।`,
      });
    }
  };

  const handleFinish = () => {
    try {
      localStorage.setItem(PERMISSION_ONBOARDING_KEY, "1");
    } catch {
      // ignore storage errors
    }
    onContinue();
  };

  if (!isOpen) return null;

  const camBadge = statusBadge(cameraStatus);
  const micBadge = statusBadge(micStatus);
  const CamIcon = camBadge.icon;
  const MicIcon = micBadge.icon;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-950/95 backdrop-blur-md overflow-y-auto">
      <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl p-5 sm:p-6 space-y-5 my-auto">
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-600 via-purple-600 to-cyan-500 flex items-center justify-center mx-auto shadow-lg shadow-indigo-500/30">
            <ShieldCheck className="w-6 h-6 text-white" />
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-white">
            Sajjat Ai — Camera ও Microphone অনুমতি
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Live Vision ও Live Voice ব্যবহারের জন্য Chrome-এর আসল অনুমতি প্রয়োজন। আপনি অনুমতি না দিলেও চ্যাট ও অন্যান্য সকল ফিচার স্বাভাবিকভাবে ব্যবহার করতে পারবেন।
          </p>
        </div>

        {/* HTTPS Warning */}
        {!isSecure && (
          <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              বর্তমান সংযোগটি HTTPS নয়। Chrome Camera/Microphone popup দেখাতে নিরাপদ{" "}
              <strong>https://</strong> লিংক প্রয়োজন।
            </span>
          </div>
        )}

        {/* Permission Status Cards */}
        <div className="space-y-2.5">
          <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-400 shrink-0">
                <Camera className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">Camera Permission</p>
                <p className="text-[11px] text-slate-400">
                  Live Vision — Front ও Rear Camera
                </p>
              </div>
            </div>
            <span
              className={`px-2 py-1 rounded-full border text-[10px] font-bold flex items-center gap-1 shrink-0 ${camBadge.cls}`}
            >
              <CamIcon className={`w-3 h-3 ${cameraStatus === "checking" ? "animate-spin" : ""}`} />
              <span>{camBadge.label}</span>
            </span>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 rounded-xl bg-purple-500/15 text-purple-400 shrink-0">
                <Mic className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">Microphone Permission</p>
                <p className="text-[11px] text-slate-400">
                  Live Voice ও Voice Conversation
                </p>
              </div>
            </div>
            <span
              className={`px-2 py-1 rounded-full border text-[10px] font-bold flex items-center gap-1 shrink-0 ${micBadge.cls}`}
            >
              <MicIcon className={`w-3 h-3 ${micStatus === "checking" ? "animate-spin" : ""}`} />
              <span>{micBadge.label}</span>
            </span>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`p-3 rounded-2xl border text-xs leading-relaxed ${
              feedback.type === "ok"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                : feedback.type === "warn"
                ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
                : "bg-rose-500/10 border-rose-500/30 text-rose-300"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Primary Permission Buttons */}
        <div className="space-y-2">
          <button
            type="button"
            disabled={requesting}
            onClick={handleRequestPermissions}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-indigo-600/20"
          >
            <Camera className="w-4 h-4" />
            <span>
              {requesting ? "Chrome অনুমতি চাওয়া হচ্ছে..." : "Camera ও Microphone অনুমতি নিন"}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={checkPermissionsStatus}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>অনুমতি যাচাই করুন</span>
            </button>
            <button
              type="button"
              disabled={requesting}
              onClick={handleRequestPermissions}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>পুনরায় চেষ্টা করুন</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowSettingsGuide((prev) => !prev)}
            className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 text-cyan-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Settings নির্দেশনা</span>
          </button>
        </div>

        {/* Collapsible Chrome Settings Guide */}
        {showSettingsGuide && (
          <div className="p-3.5 rounded-2xl bg-slate-950 border border-cyan-500/30 text-[11px] text-slate-300 space-y-1.5 leading-relaxed">
            <p className="font-bold text-cyan-300">Android Chrome-এ অনুমতি চালু করার নিয়ম:</p>
            <ol className="list-decimal pl-4 space-y-1">
              <li>Chrome-এর ঠিকানা বারের (Address Bar) বাম পাশে থাকা <strong>Tune / Lock আইকনে</strong> ট্যাপ করুন।</li>
              <li><strong>Permissions</strong> (অনুমতিসমূহ) অপশনে যান।</li>
              <li><strong>Camera</strong> এবং <strong>Microphone</strong> উভয়ই <strong>Allow</strong> করুন।</li>
              <li>এই পেজে ফিরে এসে <strong>অনুমতি যাচাই করুন</strong> বাটনে ট্যাপ করুন।</li>
            </ol>
          </div>
        )}

        {/* Privacy note & Continue button */}
        <div className="pt-2 border-t border-slate-800 space-y-2.5">
          <p className="text-[10px] text-slate-500 text-center leading-relaxed">
            Powered by Sajjat Ai • আপনার অনুমতি ছাড়া Camera বা Microphone কখনোই Background-এ চালু রাখা হয় না।
          </p>
          <button
            type="button"
            onClick={handleFinish}
            className="w-full min-h-[42px] px-4 py-2 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>
              {cameraStatus === "granted" && micStatus === "granted"
                ? "Sajjat Ai-তে প্রবেশ করুন"
                : "Continue / অনুমতি ছাড়াই চালিয়ে যান"}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
