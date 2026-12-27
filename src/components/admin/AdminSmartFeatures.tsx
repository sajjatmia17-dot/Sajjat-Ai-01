import React, { useCallback, useEffect, useState } from "react";
import {
  CalendarCheck,
  Languages,
  Monitor,
  Users,
  Eye,
  Brain,
  Mic,
  FileText,
  GraduationCap,
  ScanEye,
  Compass,
  Workflow,
  Palette,
  Code2,
  Library,
  LayoutDashboard,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Activity,
  Camera,
  Volume2,
  Video,
  Power,
  AlertTriangle,
  HeartPulse,
} from "lucide-react";
import {
  SmartFeatureAllowedRole,
  SmartFeatureConfig,
  SmartFeatureGlobalControls,
  SmartFeatureId,
  SmartFeatureActivityLog,
  SmartFeatureRolloutStage,
  SmartFeatureStatus,
  SmartFeatureSystemHealth,
  LiveVisionPolicy,
} from "../../types";
import {
  fetchAdminSmartFeaturesApi,
  updateAdminSmartFeatureApi,
  updateAdminSmartFeatureGlobalApi,
  bulkToggleAdminSmartFeaturesApi,
  clearAdminSmartFeatureLogsApi,
} from "../../api";

const FEATURE_ORDER: SmartFeatureId[] = [
  "smart_daily_planner",
  "universal_translator",
  "screen_intelligence",
  "meeting_intelligence",
  "live_vision",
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

const FEATURE_META: Record<
  SmartFeatureId,
  { icon: React.ComponentType<{ className?: string }>; accent: string; badgeBg: string }
> = {
  smart_daily_planner: { icon: CalendarCheck, accent: "text-emerald-400", badgeBg: "bg-emerald-500/15 border-emerald-500/30 text-emerald-300" },
  universal_translator: { icon: Languages, accent: "text-cyan-400", badgeBg: "bg-cyan-500/15 border-cyan-500/30 text-cyan-300" },
  screen_intelligence: { icon: Monitor, accent: "text-indigo-400", badgeBg: "bg-indigo-500/15 border-indigo-500/30 text-indigo-300" },
  meeting_intelligence: { icon: Users, accent: "text-amber-400", badgeBg: "bg-amber-500/15 border-amber-500/30 text-amber-300" },
  live_vision: { icon: Eye, accent: "text-purple-400", badgeBg: "bg-purple-500/15 border-purple-500/30 text-purple-300" },
  smart_memory: { icon: Brain, accent: "text-purple-300", badgeBg: "bg-purple-500/15 border-purple-500/30 text-purple-200" },
  voice_command_center: { icon: Mic, accent: "text-sky-400", badgeBg: "bg-sky-500/15 border-sky-500/30 text-sky-300" },
  document_intelligence: { icon: FileText, accent: "text-cyan-300", badgeBg: "bg-cyan-500/15 border-cyan-500/30 text-cyan-200" },
  personal_tutor: { icon: GraduationCap, accent: "text-emerald-300", badgeBg: "bg-emerald-500/15 border-emerald-500/30 text-emerald-200" },
  object_intelligence: { icon: ScanEye, accent: "text-amber-300", badgeBg: "bg-amber-500/15 border-amber-500/30 text-amber-200" },
  travel_companion: { icon: Compass, accent: "text-teal-400", badgeBg: "bg-teal-500/15 border-teal-500/30 text-teal-300" },
  workflow_automation: { icon: Workflow, accent: "text-indigo-300", badgeBg: "bg-indigo-500/15 border-indigo-500/30 text-indigo-200" },
  creative_studio: { icon: Palette, accent: "text-pink-400", badgeBg: "bg-pink-500/15 border-pink-500/30 text-pink-300" },
  code_intelligence: { icon: Code2, accent: "text-blue-400", badgeBg: "bg-blue-500/15 border-blue-500/30 text-blue-300" },
  knowledge_hub: { icon: Library, accent: "text-violet-400", badgeBg: "bg-violet-500/15 border-violet-500/30 text-violet-300" },
  live_conversation: { icon: Languages, accent: "text-rose-400", badgeBg: "bg-rose-500/15 border-rose-500/30 text-rose-300" },
  life_dashboard: { icon: LayoutDashboard, accent: "text-lime-400", badgeBg: "bg-lime-500/15 border-lime-500/30 text-lime-300" },
};

const ALL_PERMISSIONS = [
  { id: "camera", label: "Camera" },
  { id: "microphone", label: "Microphone" },
  { id: "screen_capture", label: "Screen Capture" },
  { id: "files", label: "Files / PDF" },
  { id: "notifications", label: "Notifications" },
  { id: "storage", label: "Storage" },
  { id: "calendar", label: "Calendar" },
  { id: "location", label: "Location" },
];

const ALL_ROLES: { id: SmartFeatureAllowedRole; label: string }[] = [
  { id: "all", label: "All Users" },
  { id: "logged_in", label: "Logged-In Only" },
  { id: "premium", label: "Premium" },
  { id: "admin", label: "Admin" },
];

const PROVIDER_OPTIONS = [
  { id: "gemini", label: "Gemini (Default Internal)" },
  { id: "openai", label: "OpenAI" },
  { id: "groq", label: "Groq" },
  { id: "openrouter", label: "OpenRouter" },
  { id: "anthropic", label: "Anthropic" },
  { id: "custom", label: "Custom" },
];

function ToggleSwitch({
  checked,
  onChange,
  activeColor = "bg-indigo-600",
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  activeColor?: string;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
        checked ? activeColor : "bg-slate-800 border border-slate-700"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

export const AdminSmartFeatures: React.FC = () => {
  const [features, setFeatures] = useState<Record<SmartFeatureId, SmartFeatureConfig> | null>(null);
  const [globalControls, setGlobalControls] = useState<SmartFeatureGlobalControls | null>(null);
  const [systemHealth, setSystemHealth] = useState<SmartFeatureSystemHealth | null>(null);
  const [logs, setLogs] = useState<SmartFeatureActivityLog[]>([]);
  const [todayStats, setTodayStats] = useState({ totalUses: 0, blockedCount: 0, errorCount: 0 });
  const [perFeatureStats, setPerFeatureStats] = useState<
    Record<string, { uses: number; blocked: number; errors: number }>
  >({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<SmartFeatureId | null>(null);
  const [savingGlobal, setSavingGlobal] = useState(false);
  const [expandedId, setExpandedId] = useState<SmartFeatureId | "">("live_vision");
  const [logFilter, setLogFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [confirmClear, setConfirmClear] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const res = await fetchAdminSmartFeaturesApi(250);
    if (res?.success && res.features) {
      setFeatures(res.features);
      setGlobalControls(res.globalControls || null);
      setSystemHealth(res.systemHealth || null);
      setLogs(res.logs || []);
      setTodayStats({
        totalUses: res.todayStats?.totalUses ?? 0,
        blockedCount: res.todayStats?.blockedCount ?? 0,
        errorCount: res.todayStats?.errorCount ?? 0,
      });
      setPerFeatureStats(res.perFeatureStats || {});
    } else {
      setNotice({
        type: "err",
        text: "Advanced AI Features ডেটা লোড হয়নি। অ্যাডমিন সেশন যাচাই করে আবার চেষ্টা করুন।",
      });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const showNotice = (type: "ok" | "err", text: string) => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice((curr) => (curr?.text === text ? null : curr));
    }, 3800);
  };

  const patchLocal = (id: SmartFeatureId, patch: Partial<SmartFeatureConfig>) => {
    setFeatures((prev) => {
      if (!prev) return prev;
      return { ...prev, [id]: { ...prev[id], ...patch } };
    });
  };

  const patchLiveVision = (patch: Partial<LiveVisionPolicy>) => {
    setFeatures((prev) => {
      if (!prev || !prev.live_vision?.liveVision) return prev;
      return {
        ...prev,
        live_vision: {
          ...prev.live_vision,
          liveVision: { ...prev.live_vision.liveVision, ...patch },
        },
      };
    });
  };

  const togglePermission = (id: SmartFeatureId, perm: string) => {
    if (!features) return;
    const curr = features[id].allowedPermissions || [];
    const next = curr.includes(perm) ? curr.filter((p) => p !== perm) : [...curr, perm];
    patchLocal(id, { allowedPermissions: next });
  };

  const toggleRole = (id: SmartFeatureId, role: SmartFeatureAllowedRole) => {
    if (!features) return;
    const curr = features[id].allowedRoles || ["all"];
    const next = curr.includes(role) ? curr.filter((r) => r !== role) : [...curr, role];
    patchLocal(id, { allowedRoles: next.length ? next : ["all"] });
  };

  const handleSaveGlobal = async () => {
    if (!globalControls) return;
    setSavingGlobal(true);
    const res = await updateAdminSmartFeatureGlobalApi(globalControls);
    setSavingGlobal(false);
    if (res.success && res.globalControls) {
      setGlobalControls(res.globalControls);
      showNotice("ok", "Global Controls সফলভাবে সেভ ও সক্রিয় হয়েছে।");
      loadAll();
    } else {
      showNotice("err", res.error || "Global Controls সংরক্ষণ ব্যর্থ হয়েছে।");
    }
  };

  const handleBulkToggle = async (enabled: boolean) => {
    setSavingGlobal(true);
    const res = await bulkToggleAdminSmartFeaturesApi(enabled);
    setSavingGlobal(false);
    if (res.success) {
      showNotice("ok", `১৭টি ফিচার একসাথে ${enabled ? "চালু" : "বন্ধ"} করা হয়েছে।`);
      loadAll();
    } else {
      showNotice("err", res.error || "Bulk পরিবর্তন ব্যর্থ হয়েছে।");
    }
  };

  const handleSaveFeature = async (id: SmartFeatureId) => {
    if (!features) return;
    setSavingId(id);
    const res = await updateAdminSmartFeatureApi(id, features[id]);
    setSavingId(null);
    if (res.success && res.feature) {
      patchLocal(id, res.feature);
      showNotice("ok", `${res.feature.name} সফলভাবে Backend-এ সেভ ও Sync হয়েছে।`);
      loadAll();
    } else {
      showNotice("err", res.error || "সংরক্ষণ ব্যর্থ হয়েছে।");
    }
  };

  const handleClearLogs = async () => {
    const res = await clearAdminSmartFeatureLogsApi();
    setConfirmClear(false);
    if (res.success) {
      setLogs([]);
      showNotice("ok", `${res.cleared ?? 0}টি লগ মুছে ফেলা হয়েছে।`);
    } else {
      showNotice("err", "লগ পরিষ্কার করা যায়নি।");
    }
  };

  const filteredLogs = logs.filter(
    (l) => (logFilter === "all" || l.featureId === logFilter) && (statusFilter === "all" || l.status === statusFilter)
  );

  return (
    <div className="space-y-5 pt-4 border-t border-slate-800/80">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-br from-slate-900 via-slate-900 to-purple-950/30 border border-purple-500/30 rounded-3xl p-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <ShieldCheck className="w-5 h-5 text-purple-400" />
            <h2 className="text-base sm:text-lg font-bold text-white">
              Advanced AI Feature Management (17 Features)
            </h2>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 font-semibold">
              Server Enforced
            </span>
          </div>
          <p className="text-xs text-slate-400">
            ৫টি Core + ১২টি Advanced ফিচার, Global Emergency Kill Switch, Rollout Control ও Usage Analytics।
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <span className="text-[11px] px-2.5 py-1 rounded-xl bg-slate-950 border border-slate-800 text-emerald-300 font-semibold">
            ব্যবহার: {todayStats.totalUses}
          </span>
          <span className="text-[11px] px-2.5 py-1 rounded-xl bg-slate-950 border border-slate-800 text-rose-300 font-semibold">
            ব্লক: {todayStats.blockedCount}
          </span>
          <span className="text-[11px] px-2.5 py-1 rounded-xl bg-slate-950 border border-slate-800 text-amber-300 font-semibold">
            ত্রুটি: {todayStats.errorCount}
          </span>
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>রিফ্রেশ</span>
          </button>
        </div>
      </div>

      {/* System Health + Global Controls */}
      {globalControls && (
        <div className="rounded-3xl bg-slate-900 border border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Power className="w-4 h-4 text-rose-400" />
              Global Controls & System Health
            </h3>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={savingGlobal}
                onClick={() => handleBulkToggle(true)}
                className="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold cursor-pointer"
              >
                Enable All 17
              </button>
              <button
                type="button"
                disabled={savingGlobal}
                onClick={() => handleBulkToggle(false)}
                className="px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-300 text-[11px] font-bold cursor-pointer"
              >
                Disable All 17
              </button>
            </div>
          </div>

          {systemHealth && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center gap-2">
                <HeartPulse className="w-4 h-4 text-emerald-400 shrink-0" />
                <div>
                  <p className="text-white font-bold">{systemHealth.enabledCount}/{systemHealth.totalFeatures}</p>
                  <p className="text-[10px] text-slate-400">Enabled</p>
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <p className="text-cyan-300 font-bold">{systemHealth.availableCount}</p>
                <p className="text-[10px] text-slate-400">Available</p>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <p className="text-amber-300 font-bold">{systemHealth.maintenanceCount}</p>
                <p className="text-[10px] text-slate-400">Maintenance</p>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <p className={`font-bold ${systemHealth.killSwitchActive ? "text-rose-400" : "text-emerald-400"}`}>
                  {systemHealth.killSwitchActive ? "ACTIVE" : "OFF"}
                </p>
                <p className="text-[10px] text-slate-400">Kill Switch</p>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <p className={`font-bold ${systemHealth.geminiKeyConfigured ? "text-emerald-400" : "text-amber-400"}`}>
                  {systemHealth.geminiKeyConfigured ? "Connected" : "Missing"}
                </p>
                <p className="text-[10px] text-slate-400">Server AI Key</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-2xl bg-rose-950/20 border border-rose-500/30 flex items-center justify-between gap-2">
              <div>
                <p className="font-bold text-rose-200 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Emergency Kill Switch
                </p>
                <p className="text-[10px] text-rose-200/80">শুধু ১৭টি AI ফিচার বন্ধ করবে; Login/Firebase নিরাপদ থাকবে।</p>
              </div>
              <ToggleSwitch
                checked={globalControls.globalKillSwitch}
                onChange={(next) => setGlobalControls((prev) => (prev ? { ...prev, globalKillSwitch: next } : prev))}
                activeColor="bg-rose-600"
                label="Global Kill Switch"
              />
            </div>

            <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
              <div>
                <p className="font-bold text-slate-100">Global Maintenance Mode</p>
                <p className="text-[10px] text-slate-400">সব AI ফিচারে রক্ষণাবেক্ষণ বার্তা দেখাবে।</p>
              </div>
              <ToggleSwitch
                checked={globalControls.globalMaintenanceMode}
                onChange={(next) => setGlobalControls((prev) => (prev ? { ...prev, globalMaintenanceMode: next } : prev))}
                activeColor="bg-amber-600"
                label="Global Maintenance Mode"
              />
            </div>

            <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-1">
              <label className="font-bold text-slate-200 text-[11px] block">
                Global Daily Limit Override (0 = পর-ফিচার সীমা)
              </label>
              <input
                type="number"
                min={0}
                max={10000}
                value={globalControls.globalDailyLimitOverride}
                onChange={(e) =>
                  setGlobalControls((prev) =>
                    prev ? { ...prev, globalDailyLimitOverride: Math.max(0, Number(e.target.value) || 0) } : prev
                  )
                }
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono text-xs"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={globalControls.globalMaintenanceMessage}
              onChange={(e) =>
                setGlobalControls((prev) => (prev ? { ...prev, globalMaintenanceMessage: e.target.value } : prev))
              }
              placeholder="Global maintenance message..."
              className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
            />
            <button
              type="button"
              disabled={savingGlobal}
              onClick={handleSaveGlobal}
              className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingGlobal ? "সেভ হচ্ছে..." : "Global সেভ করুন"}</span>
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div
          className={`p-3 rounded-2xl border text-xs flex items-center gap-2 ${
            notice.type === "ok"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              : "bg-rose-500/10 border-rose-500/30 text-rose-300"
          }`}
        >
          {notice.type === "ok" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* 17 Individual Feature Management Cards */}
      {loading && !features ? (
        <div className="p-8 text-center text-xs text-slate-400 bg-slate-900 border border-slate-800 rounded-3xl">
          ১৭টি ফিচার কনফিগারেশন লোড হচ্ছে...
        </div>
      ) : !features ? (
        <div className="p-6 text-center text-xs text-rose-300 bg-rose-950/20 border border-rose-500/30 rounded-3xl">
          কোনো কনফিগারেশন পাওয়া যায়নি। রিফ্রেশ বাটনে ক্লিক করুন।
        </div>
      ) : (
        <div className="space-y-3">
          {FEATURE_ORDER.map((id, idx) => {
            const feat = features[id];
            if (!feat) return null;
            const meta = FEATURE_META[id];
            const IconComp = meta.icon;
            const isExpanded = expandedId === id;
            const isSaving = savingId === id;

            return (
              <div
                key={id}
                className={`rounded-3xl border transition-all overflow-hidden ${
                  feat.enabled ? "bg-slate-900/95 border-slate-800" : "bg-slate-950/70 border-slate-900"
                }`}
              >
                {/* Card Header */}
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? "" : id)}
                    className="flex items-start sm:items-center gap-3 text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <div className={`p-2.5 rounded-2xl bg-slate-950 border border-slate-800 shrink-0 ${meta.accent}`}>
                      <IconComp className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] text-slate-500 font-mono">#{idx + 1}</span>
                        <h3 className="text-sm font-bold text-white">{feat.name}</h3>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono">
                          v{feat.version}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${
                            feat.accessTier === "premium"
                              ? "bg-amber-500/15 border-amber-500/30 text-amber-300"
                              : "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                          }`}
                        >
                          {feat.accessTier === "premium" ? "Premium" : "Free"}
                        </span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${meta.badgeBg}`}>
                          {feat.status}
                        </span>
                        {(feat.maintenanceMode || feat.status === "maintenance") && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-300 font-semibold">
                            Maintenance
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5 truncate">{feat.description}</p>
                      <div className="flex items-center gap-2 mt-1.5 flex-wrap text-[10px] font-semibold">
                        <span className="px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-800 text-emerald-300">
                          ব্যবহার: {perFeatureStats[id]?.uses ?? 0}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-800 text-rose-300">
                          ব্লক: {perFeatureStats[id]?.blocked ?? 0}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-800 text-amber-300">
                          ত্রুটি: {perFeatureStats[id]?.errors ?? 0}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-800 text-indigo-300">
                          Rollout: {feat.rolloutStage || "all"} ({feat.rolloutPercent ?? 100}%)
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                    <div className="flex items-center gap-2 text-[11px] text-slate-400">
                      <span>{feat.enabled ? "চালু" : "বন্ধ"}</span>
                      <ToggleSwitch
                        checked={feat.enabled}
                        onChange={(next) => patchLocal(id, { enabled: next })}
                        activeColor="bg-emerald-600"
                        label={`${feat.name} enable toggle`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? "" : id)}
                      className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Expanded 15-control Panel */}
                {isExpanded && (
                  <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-slate-800/80 space-y-4 bg-slate-950/30 text-xs">
                    {/* Quick switches */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                        <span className="text-slate-200 font-semibold">Show in User Settings</span>
                        <ToggleSwitch
                          checked={feat.showInUserSettings}
                          onChange={(next) => patchLocal(id, { showInUserSettings: next })}
                          activeColor="bg-cyan-600"
                        />
                      </div>
                      <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                        <span className="text-slate-200 font-semibold">Maintenance Mode</span>
                        <ToggleSwitch
                          checked={feat.maintenanceMode}
                          onChange={(next) => patchLocal(id, { maintenanceMode: next })}
                          activeColor="bg-rose-600"
                        />
                      </div>
                      <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                        <span className="text-slate-200 font-semibold">Access Tier</span>
                        <select
                          value={feat.accessTier}
                          onChange={(e) => patchLocal(id, { accessTier: e.target.value as any })}
                          className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
                        >
                          <option value="free">Free</option>
                          <option value="premium">Premium</option>
                        </select>
                      </div>
                    </div>

                    {/* Core metadata grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="space-y-1">
                        <span className="text-slate-400 font-semibold">Availability Status</span>
                        <select
                          value={feat.status}
                          onChange={(e) => patchLocal(id, { status: e.target.value as SmartFeatureStatus })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                        >
                          <option value="available">Available</option>
                          <option value="in_development">In Development</option>
                          <option value="coming_soon">Coming Soon</option>
                          <option value="maintenance">Maintenance</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-slate-400 font-semibold">Daily Usage Limit (0 = Unlimited)</span>
                        <input
                          type="number"
                          min={0}
                          max={10000}
                          value={feat.dailyUsageLimit}
                          onChange={(e) => patchLocal(id, { dailyUsageLimit: Math.max(0, Number(e.target.value) || 0) })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-slate-400 font-semibold">Max Session Duration (sec)</span>
                        <input
                          type="number"
                          min={30}
                          max={3600}
                          value={feat.maxSessionDurationSec ?? 600}
                          onChange={(e) =>
                            patchLocal(id, {
                              maxSessionDurationSec: Math.max(30, Math.min(3600, Number(e.target.value) || 600)),
                            })
                          }
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono"
                        />
                      </label>
                    </div>

                    {/* Provider / Model / Version */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="space-y-1">
                        <span className="text-slate-400 font-semibold">Internal AI Provider</span>
                        <select
                          value={feat.apiProvider}
                          onChange={(e) => patchLocal(id, { apiProvider: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                        >
                          {PROVIDER_OPTIONS.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-slate-400 font-semibold">Internal Model ID (Hidden from Users)</span>
                        <input
                          type="text"
                          value={feat.aiModel}
                          onChange={(e) => patchLocal(id, { aiModel: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-cyan-200 font-mono"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-slate-400 font-semibold">Feature Version</span>
                        <input
                          type="text"
                          value={feat.version}
                          onChange={(e) => patchLocal(id, { version: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white font-mono"
                        />
                      </label>
                    </div>

                    {/* Rollout Control + Maintenance Message */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="space-y-1">
                        <span className="text-slate-400 font-semibold">Rollout Stage</span>
                        <select
                          value={feat.rolloutStage || "all"}
                          onChange={(e) => patchLocal(id, { rolloutStage: e.target.value as SmartFeatureRolloutStage })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                        >
                          <option value="all">All Users</option>
                          <option value="beta">Beta</option>
                          <option value="admin_only">Admin Only</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-slate-400 font-semibold">Rollout % ({feat.rolloutPercent ?? 100}%)</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={feat.rolloutPercent ?? 100}
                          onChange={(e) => patchLocal(id, { rolloutPercent: Number(e.target.value) })}
                          className="w-full mt-2 accent-indigo-500"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-slate-400 font-semibold">Maintenance Message</span>
                        <input
                          type="text"
                          value={feat.maintenanceMessage || ""}
                          onChange={(e) => patchLocal(id, { maintenanceMessage: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                        />
                      </label>
                    </div>

                    {/* Access Roles + Permissions */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <span className="text-slate-400 font-semibold block">Feature Access Control (Roles)</span>
                        <div className="flex flex-wrap gap-1.5">
                          {ALL_ROLES.map((r) => {
                            const active = (feat.allowedRoles || ["all"]).includes(r.id);
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => toggleRole(id, r.id)}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                  active
                                    ? "bg-indigo-600/25 border-indigo-500/50 text-indigo-200"
                                    : "bg-slate-950 border-slate-800 text-slate-400"
                                }`}
                              >
                                {r.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <span className="text-slate-400 font-semibold block">Permission Requirements</span>
                        <div className="flex flex-wrap gap-1.5">
                          {ALL_PERMISSIONS.map((p) => {
                            const active = (feat.allowedPermissions || []).includes(p.id);
                            return (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => togglePermission(id, p.id)}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                  active
                                    ? "bg-cyan-600/25 border-cyan-500/50 text-cyan-200"
                                    : "bg-slate-950 border-slate-800 text-slate-400"
                                }`}
                              >
                                {p.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Dedicated Live Vision Policy */}
                    {id === "live_vision" && feat.liveVision && (
                      <div className="p-4 rounded-2xl bg-purple-950/20 border border-purple-500/30 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-bold text-purple-200 flex items-center gap-1.5">
                            <Eye className="w-4 h-4" />
                            Live Vision Dedicated Policy
                          </h4>
                          <div className="flex items-center gap-2 text-[11px] text-purple-200">
                            <span>Master Switch</span>
                            <ToggleSwitch
                              checked={feat.liveVision.masterEnabled}
                              onChange={(next) => patchLiveVision({ masterEnabled: next })}
                              activeColor="bg-purple-600"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-slate-200">
                              <Camera className="w-3.5 h-3.5 text-cyan-400" /> Front Camera
                            </span>
                            <ToggleSwitch
                              checked={feat.liveVision.frontCameraEnabled}
                              onChange={(next) => patchLiveVision({ frontCameraEnabled: next })}
                              activeColor="bg-cyan-600"
                            />
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-slate-200">
                              <Camera className="w-3.5 h-3.5 text-emerald-400" /> Back Camera
                            </span>
                            <ToggleSwitch
                              checked={feat.liveVision.backCameraEnabled}
                              onChange={(next) => patchLiveVision({ backCameraEnabled: next })}
                              activeColor="bg-emerald-600"
                            />
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-slate-200">
                              <Mic className="w-3.5 h-3.5 text-indigo-400" /> Live Voice
                            </span>
                            <ToggleSwitch
                              checked={feat.liveVision.liveVoiceEnabled}
                              onChange={(next) => patchLiveVision({ liveVoiceEnabled: next })}
                              activeColor="bg-indigo-600"
                            />
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-slate-200">
                              <Volume2 className="w-3.5 h-3.5 text-amber-400" /> AI Voice Guidance
                            </span>
                            <ToggleSwitch
                              checked={feat.liveVision.aiVoiceGuidanceEnabled}
                              onChange={(next) => patchLiveVision({ aiVoiceGuidanceEnabled: next })}
                              activeColor="bg-amber-600"
                            />
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-slate-200">
                              <Video className="w-3.5 h-3.5 text-purple-400" /> Video Analysis
                            </span>
                            <ToggleSwitch
                              checked={feat.liveVision.realtimeVideoAnalysisEnabled}
                              onChange={(next) => patchLiveVision({ realtimeVideoAnalysisEnabled: next })}
                              activeColor="bg-purple-600"
                            />
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2">
                            <span className="text-slate-200">Recording Allowed</span>
                            <ToggleSwitch
                              checked={feat.liveVision.recordingAllowed}
                              onChange={(next) => patchLiveVision({ recordingAllowed: next })}
                              activeColor="bg-rose-600"
                            />
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2">
                            <span className="text-slate-200">Require Camera Consent</span>
                            <ToggleSwitch
                              checked={feat.liveVision.requireCameraPermission}
                              onChange={(next) => patchLiveVision({ requireCameraPermission: next })}
                              activeColor="bg-emerald-600"
                            />
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2">
                            <span className="text-slate-200">Require Mic Consent</span>
                            <ToggleSwitch
                              checked={feat.liveVision.requireMicrophonePermission}
                              onChange={(next) => patchLiveVision({ requireMicrophonePermission: next })}
                              activeColor="bg-emerald-600"
                            />
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2">
                            <span className="text-slate-200">Session Limit (sec)</span>
                            <input
                              type="number"
                              min={30}
                              max={3600}
                              value={feat.liveVision.sessionDurationLimitSec}
                              onChange={(e) =>
                                patchLiveVision({
                                  sessionDurationLimitSec: Math.max(30, Math.min(3600, Number(e.target.value) || 300)),
                                })
                              }
                              className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-right text-white font-mono"
                            />
                          </div>
                        </div>
                        <textarea
                          rows={2}
                          value={feat.liveVision.privacyPolicyText}
                          onChange={(e) => patchLiveVision({ privacyPolicyText: e.target.value })}
                          className="w-full bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 text-slate-200"
                        />
                      </div>
                    )}

                    {/* Save Row */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                      <span className="text-[10px] text-slate-500 font-mono">
                        Updated: {new Date(feat.updatedAt).toLocaleString("bn-BD")} • {feat.updatedBy}
                      </span>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleSaveFeature(id)}
                        className="px-4 py-2 rounded-2xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shadow-md"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{isSaving ? "সেভ হচ্ছে..." : `${feat.name} সেভ করুন`}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Activity & Error Logs */}
      <div className="rounded-3xl bg-slate-900 border border-slate-800 p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-bold text-white">Activity & Error Logs (All 17 Features)</h3>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="all">সব স্ট্যাটাস</option>
              <option value="used">Used</option>
              <option value="allowed">Allowed</option>
              <option value="blocked">Blocked</option>
              <option value="error">Errors Only</option>
            </select>
            <select
              value={logFilter}
              onChange={(e) => setLogFilter(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="all">সব ফিচার</option>
              <option value="global">Global Controls</option>
              {FEATURE_ORDER.map((id) => (
                <option key={id} value={id}>
                  {features?.[id]?.name || id}
                </option>
              ))}
            </select>
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>লগ মুছুন</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleClearLogs}
                  className="px-2.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
                >
                  নিশ্চিত
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs cursor-pointer"
                >
                  বাতিল
                </button>
              </div>
            )}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">কোনো অ্যাক্টিভিটি বা এরর লগ নেই।</p>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {filteredLogs.map((entry) => (
              <div
                key={entry.id}
                className={`p-2.5 rounded-2xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 ${
                  entry.status === "blocked" || entry.status === "error"
                    ? "bg-rose-950/20 border-rose-500/30 text-rose-200"
                    : "bg-slate-950 border-slate-800 text-slate-300"
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                        entry.status === "blocked" || entry.status === "error"
                          ? "bg-rose-500/20 text-rose-300"
                          : entry.status === "used"
                          ? "bg-cyan-500/20 text-cyan-300"
                          : "bg-emerald-500/20 text-emerald-300"
                      }`}
                    >
                      {entry.status}
                    </span>
                    <span className="font-mono text-[11px] text-white font-semibold">{entry.featureId}</span>
                    <span className="text-[10px] text-slate-400">{entry.action}</span>
                  </div>
                  <p className="text-[11px] text-slate-300 break-words">{entry.reason}</p>
                </div>
                <div className="text-[10px] text-slate-500 font-mono shrink-0 text-left sm:text-right">
                  <div>{entry.actorEmail}</div>
                  <div>{new Date(entry.timestamp).toLocaleString("bn-BD")}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
