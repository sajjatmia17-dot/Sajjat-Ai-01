import crypto from "crypto";
import fs from "fs";
import path from "path";

export type SmartFeatureId =
  | "smart_daily_planner"
  | "universal_translator"
  | "screen_intelligence"
  | "meeting_intelligence"
  | "live_vision"
  | "smart_memory"
  | "voice_command_center"
  | "document_intelligence"
  | "personal_tutor"
  | "object_intelligence"
  | "travel_companion"
  | "workflow_automation"
  | "creative_studio"
  | "code_intelligence"
  | "knowledge_hub"
  | "live_conversation"
  | "life_dashboard";

export type SmartFeatureCategory = "core" | "productivity" | "media_vision" | "learning_life";
export type SmartFeatureStatus = "available" | "in_development" | "coming_soon" | "maintenance";
export type SmartFeatureAccessTier = "free" | "premium";
export type SmartFeatureRolloutStage = "all" | "beta" | "admin_only";
export type SmartFeatureAllowedRole = "all" | "logged_in" | "premium" | "admin";

export interface LiveVisionPolicy {
  masterEnabled: boolean;
  frontCameraEnabled: boolean;
  backCameraEnabled: boolean;
  liveVoiceEnabled: boolean;
  aiVoiceGuidanceEnabled: boolean;
  realtimeVideoAnalysisEnabled: boolean;
  requireCameraPermission: boolean;
  requireMicrophonePermission: boolean;
  sessionDurationLimitSec: number;
  privacyPolicyText: string;
  recordingAllowed: boolean;
}

export interface SmartFeatureGlobalControls {
  globalKillSwitch: boolean;
  globalMaintenanceMode: boolean;
  globalMaintenanceMessage: string;
  globalDailyLimitOverride: number; // 0 = use per-feature limit
  updatedAt: string;
  updatedBy: string;
}

export interface SmartFeatureConfig {
  id: SmartFeatureId;
  category: SmartFeatureCategory;
  name: string;
  nameBn: string;
  description: string;
  enabled: boolean;
  showInUserSettings: boolean;
  status: SmartFeatureStatus;
  accessTier: SmartFeatureAccessTier;
  dailyUsageLimit: number; // 0 = unlimited
  maxSessionDurationSec: number; // 30..3600
  aiModel: string;
  apiProvider: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  rolloutStage: SmartFeatureRolloutStage;
  rolloutPercent: number; // 0..100
  allowedRoles: SmartFeatureAllowedRole[];
  allowedPermissions: string[];
  version: string;
  updatedAt: string;
  updatedBy: string;
  liveVision?: LiveVisionPolicy;
}

export interface SmartFeatureActivityLog {
  id: string;
  featureId: SmartFeatureId | "global";
  action: string;
  actorUid: string;
  actorEmail: string;
  status: "allowed" | "blocked" | "used" | "error";
  reason: string;
  timestamp: string;
}

interface StoredSmartFeaturesState {
  schemaVersion: number;
  globalControls: SmartFeatureGlobalControls;
  features: Record<SmartFeatureId, SmartFeatureConfig>;
  dailyUsage: Record<string, Record<string, number>>; // dateKey -> "actorKey::featureId" -> count
  logs: SmartFeatureActivityLog[];
  updatedAt: string;
  updatedBy: string;
}

const PRIMARY_STORE_FILE = path.join(process.cwd(), ".sajjat-smart-features.json");
const FALLBACK_STORE_FILE = "/tmp/.sajjat-smart-features.json";
const MAX_LOGS = 400;
const SCHEMA_VERSION = 3;

function getReadableStoreFile(): string {
  try {
    if (fs.existsSync(FALLBACK_STORE_FILE)) return FALLBACK_STORE_FILE;
  } catch {
    // ignore
  }
  return PRIMARY_STORE_FILE;
}

export const VALID_SMART_FEATURE_IDS: SmartFeatureId[] = [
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

const VALID_STATUSES: SmartFeatureStatus[] = [
  "available",
  "in_development",
  "coming_soon",
  "maintenance",
];
const VALID_ACCESS_TIERS: SmartFeatureAccessTier[] = ["free", "premium"];
const VALID_ROLLOUT_STAGES: SmartFeatureRolloutStage[] = ["all", "beta", "admin_only"];
const VALID_ALLOWED_ROLES: SmartFeatureAllowedRole[] = ["all", "logged_in", "premium", "admin"];
const VALID_PROVIDERS = ["gemini", "openai", "groq", "openrouter", "anthropic", "custom"];
const VALID_PERMISSIONS = [
  "camera",
  "microphone",
  "screen_capture",
  "notifications",
  "storage",
  "calendar",
  "files",
  "location",
];

function nowIso(): string {
  return new Date().toISOString();
}

function todayUtcKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function createDefaultGlobalControls(): SmartFeatureGlobalControls {
  return {
    globalKillSwitch: false,
    globalMaintenanceMode: false,
    globalMaintenanceMessage:
      "সিস্টেম রক্ষণাবেক্ষণ চলছে। Login, Firebase ও চ্যাট হিস্ট্রি স্বাভাবিক আছে; কিছুক্ষণ পর Advanced AI Features আবার চালু হবে।",
    globalDailyLimitOverride: 0,
    updatedAt: nowIso(),
    updatedBy: "system",
  };
}

function baseFeature(
  cfg: Omit<
    SmartFeatureConfig,
    | "enabled"
    | "showInUserSettings"
    | "status"
    | "accessTier"
    | "aiModel"
    | "apiProvider"
    | "maintenanceMode"
    | "maintenanceMessage"
    | "rolloutStage"
    | "rolloutPercent"
    | "allowedRoles"
    | "version"
    | "updatedAt"
    | "updatedBy"
  > &
    Partial<SmartFeatureConfig>
): SmartFeatureConfig {
  return {
    enabled: true,
    showInUserSettings: true,
    status: "available",
    accessTier: "free",
    aiModel: "gemini-3.8-flash",
    apiProvider: "gemini",
    maintenanceMode: false,
    maintenanceMessage: "এই ফিচারে সাময়িক রক্ষণাবেক্ষণ চলছে। অনুগ্রহ করে পরে আবার চেষ্টা করুন।",
    rolloutStage: "all",
    rolloutPercent: 100,
    allowedRoles: ["all"],
    version: "1.0.0",
    updatedAt: nowIso(),
    updatedBy: "system",
    ...cfg,
  };
}

function createDefaultFeatures(): Record<SmartFeatureId, SmartFeatureConfig> {
  return {
    // ===== A. Existing 5 Core Features =====
    smart_daily_planner: baseFeature({
      id: "smart_daily_planner",
      category: "core",
      name: "Smart Daily Planner",
      nameBn: "স্মার্ট ডেইলি প্ল্যানার",
      description: "দৈনিক কাজের পরিকল্পনা, অগ্রাধিকার, রিমাইন্ডার, সময়সূচি ও সম্পন্ন কাজের অগ্রগতি।",
      dailyUsageLimit: 30,
      maxSessionDurationSec: 900,
      allowedPermissions: ["notifications", "calendar", "storage"],
    }),
    universal_translator: baseFeature({
      id: "universal_translator",
      category: "core",
      name: "Universal Translator",
      nameBn: "ইউনিভার্সাল ট্রান্সলেটর",
      description: "টেক্সট, ভয়েস ও ক্যামেরা/ছবির লেখা শনাক্ত করে বাংলা ও ইংরেজিসহ বহু ভাষায় অনুবাদ।",
      dailyUsageLimit: 50,
      maxSessionDurationSec: 900,
      aiModel: "gemini-3.1-flash-lite",
      allowedPermissions: ["microphone", "camera", "storage"],
    }),
    screen_intelligence: baseFeature({
      id: "screen_intelligence",
      category: "core",
      name: "Screen Intelligence",
      nameBn: "স্ক্রিন ইন্টেলিজেন্স",
      description: "সম্মতি নিয়ে স্ক্রিন শেয়ার বা স্ক্রিনশট বিশ্লেষণ, প্রশ্নোত্তর ও বাংলা ভয়েস গাইডেন্স।",
      dailyUsageLimit: 25,
      maxSessionDurationSec: 600,
      allowedPermissions: ["screen_capture", "storage"],
    }),
    meeting_intelligence: baseFeature({
      id: "meeting_intelligence",
      category: "core",
      name: "Meeting Intelligence",
      nameBn: "মিটিং ইন্টেলিজেন্স",
      description: "মিটিং নোট, ভয়েস ইনপুট, বাংলা ও ইংরেজি সারাংশ, মূল সিদ্ধান্ত ও Action Items/Task List।",
      dailyUsageLimit: 20,
      maxSessionDurationSec: 1800,
      allowedPermissions: ["microphone", "storage"],
    }),
    live_vision: baseFeature({
      id: "live_vision",
      category: "core",
      name: "Sajjat Ai Live Vision",
      nameBn: "সাজ্জাত এআই লাইভ ভিশন",
      description: "Front/Rear ক্যামেরা ও ভয়েস ব্যবহার করে রিয়েল-টাইম ভিজ্যুয়াল গাইডেন্স (Recording বন্ধ)।",
      dailyUsageLimit: 15,
      maxSessionDurationSec: 300,
      allowedPermissions: ["camera", "microphone"],
      liveVision: {
        masterEnabled: true,
        frontCameraEnabled: true,
        backCameraEnabled: true,
        liveVoiceEnabled: true,
        aiVoiceGuidanceEnabled: true,
        realtimeVideoAnalysisEnabled: true,
        requireCameraPermission: true,
        requireMicrophonePermission: true,
        sessionDurationLimitSec: 300,
        privacyPolicyText:
          "ক্যামেরা ও মাইক্রোফোন শুধু আপনার স্পষ্ট অনুমতি সাপেক্ষে সক্রিয় হবে এবং কোনো ভিডিও স্বয়ংক্রিয়ভাবে সংরক্ষণ করা হবে না।",
        recordingAllowed: false,
      },
    }),

    // ===== B. New 12 Advanced Features =====
    smart_memory: baseFeature({
      id: "smart_memory",
      category: "productivity",
      name: "Sajjat Ai Smart Memory",
      nameBn: "স্মার্ট মেমোরি",
      description: "আপনার অনুমোদিত তথ্য মনে রাখা, অনুসন্ধান, সংশোধন, প্রাইভেসি নিয়ন্ত্রণ ও কাজের ধারাবাহিকতা।",
      dailyUsageLimit: 30,
      maxSessionDurationSec: 900,
      allowedPermissions: ["storage"],
    }),
    voice_command_center: baseFeature({
      id: "voice_command_center",
      category: "productivity",
      name: "Sajjat Ai Voice Command Center",
      nameBn: "ভয়েস কমান্ড সেন্টার",
      description: "ভয়েস কমান্ডে ফিচার নেভিগেশন, টাস্ক/রিমাইন্ডার তৈরি ও অনুমোদিত অ্যাকশন নিশ্চিতকরণ।",
      dailyUsageLimit: 40,
      maxSessionDurationSec: 600,
      allowedPermissions: ["microphone", "notifications", "storage"],
    }),
    document_intelligence: baseFeature({
      id: "document_intelligence",
      category: "productivity",
      name: "Sajjat Ai Document Intelligence",
      nameBn: "ডকুমেন্ট ইন্টেলিজেন্স",
      description: "PDF, টেক্সট ডকুমেন্ট ও ছবি বিশ্লেষণ, OCR, সারাংশ, প্রশ্নোত্তর ও রিপোর্ট ডাউনলোড।",
      dailyUsageLimit: 25,
      maxSessionDurationSec: 1200,
      allowedPermissions: ["files", "storage"],
    }),
    personal_tutor: baseFeature({
      id: "personal_tutor",
      category: "learning_life",
      name: "Sajjat Ai Personal Tutor",
      nameBn: "পার্সোনাল টিউটর",
      description: "বাংলায় সহজ ব্যাখ্যা, ধাপে ধাপে সমাধান, প্র্যাকটিস প্রশ্ন, কুইজ ও শেখার অগ্রগতি।",
      dailyUsageLimit: 35,
      maxSessionDurationSec: 1800,
      allowedPermissions: ["storage"],
    }),
    object_intelligence: baseFeature({
      id: "object_intelligence",
      category: "media_vision",
      name: "Sajjat Ai Object Intelligence",
      nameBn: "অবজেক্ট ইন্টেলিজেন্স",
      description: "ক্যামেরা বা ছবি থেকে বস্তু ও লেখা শনাক্তকরণ, সাধারণ ব্যবহার ও অনিশ্চয়তার স্পষ্ট সতর্কতা।",
      dailyUsageLimit: 25,
      maxSessionDurationSec: 600,
      allowedPermissions: ["camera", "files"],
    }),
    travel_companion: baseFeature({
      id: "travel_companion",
      category: "learning_life",
      name: "Sajjat Ai Travel Companion",
      nameBn: "ট্রাভেল কম্প্যানিয়ন",
      description: "ভ্রমণ পরিকল্পনা, গন্তব্য তথ্য, রুট, ম্যাপ লিংক, চেকলিস্ট ও সময়সূচি ব্যবস্থাপনা।",
      dailyUsageLimit: 25,
      maxSessionDurationSec: 1200,
      allowedPermissions: ["location", "storage"],
    }),
    workflow_automation: baseFeature({
      id: "workflow_automation",
      category: "productivity",
      name: "Sajjat Ai Workflow Automation",
      nameBn: "ওয়ার্কফ্লো অটোমেশন",
      description: "কাস্টম ওয়ার্কফ্লো, রিমাইন্ডার নিয়ম, হিস্ট্রি, চালু/বন্ধ সুইচ ও নিশ্চিতকরণসহ অটোমেশন।",
      dailyUsageLimit: 30,
      maxSessionDurationSec: 900,
      allowedPermissions: ["notifications", "storage"],
    }),
    creative_studio: baseFeature({
      id: "creative_studio",
      category: "media_vision",
      name: "Sajjat Ai Creative Studio",
      nameBn: "ক্রিয়েটিভ স্টুডিও",
      description: "AI ইমেজ জেনারেটর লঞ্চ, পোস্টার/লোগো কনসেপ্ট, সোশ্যাল পোস্ট, ভিডিও স্ক্রিপ্ট ও প্রম্পট তৈরি।",
      dailyUsageLimit: 30,
      maxSessionDurationSec: 1200,
      allowedPermissions: ["storage", "files"],
    }),
    code_intelligence: baseFeature({
      id: "code_intelligence",
      category: "productivity",
      name: "Sajjat Ai Code Intelligence",
      nameBn: "কোড ইন্টেলিজেন্স",
      description: "কোড ব্যাখ্যা, রিভিউ, ডিবাগিং, এরর বিশ্লেষণ, জেনারেশন ও নিরাপদ ডেভেলপমেন্ট গাইডেন্স।",
      dailyUsageLimit: 35,
      maxSessionDurationSec: 1800,
      allowedPermissions: ["storage"],
    }),
    knowledge_hub: baseFeature({
      id: "knowledge_hub",
      category: "learning_life",
      name: "Sajjat Ai Knowledge Hub",
      nameBn: "নলেজ হাব",
      description: "ব্যক্তিগত নোট ও ডকুমেন্ট লাইব্রেরি, ক্যাটাগরি, সার্চ ও উৎস-উল্লেখসহ প্রশ্নোত্তর।",
      dailyUsageLimit: 30,
      maxSessionDurationSec: 1200,
      allowedPermissions: ["files", "storage"],
    }),
    live_conversation: baseFeature({
      id: "live_conversation",
      category: "media_vision",
      name: "Sajjat Ai Live Conversation",
      nameBn: "লাইভ কনভার্সেশন",
      description: "সম্মতিসহ দুই-তরফা লাইভ ভয়েস অনুবাদ, বহুভাষী ট্রান্সক্রিপ্ট ও স্পোকেন রিপ্লাই (Recording বন্ধ)।",
      dailyUsageLimit: 25,
      maxSessionDurationSec: 600,
      allowedPermissions: ["microphone"],
    }),
    life_dashboard: baseFeature({
      id: "life_dashboard",
      category: "learning_life",
      name: "Sajjat Ai Life Dashboard",
      nameBn: "লাইফ ড্যাশবোর্ড",
      description: "দৈনিক কাজ, পড়াশোনা, লক্ষ্য, সময়সূচি, সম্পন্ন অ্যাক্টিভিটি ও সাপ্তাহিক AI রিপোর্ট।",
      dailyUsageLimit: 25,
      maxSessionDurationSec: 900,
      allowedPermissions: ["storage"],
    }),
  };
}

function createDefaultState(): StoredSmartFeaturesState {
  return {
    schemaVersion: SCHEMA_VERSION,
    globalControls: createDefaultGlobalControls(),
    features: createDefaultFeatures(),
    dailyUsage: {},
    logs: [],
    updatedAt: nowIso(),
    updatedBy: "system",
  };
}

function sanitizeString(value: unknown, fallback: string, maxLen = 200): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, " ").trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sanitizeLiveVisionPolicy(
  base: LiveVisionPolicy,
  patch: Partial<LiveVisionPolicy> | undefined
): LiveVisionPolicy {
  if (!patch || typeof patch !== "object") return { ...base };
  return {
    masterEnabled: typeof patch.masterEnabled === "boolean" ? patch.masterEnabled : base.masterEnabled,
    frontCameraEnabled:
      typeof patch.frontCameraEnabled === "boolean" ? patch.frontCameraEnabled : base.frontCameraEnabled,
    backCameraEnabled:
      typeof patch.backCameraEnabled === "boolean" ? patch.backCameraEnabled : base.backCameraEnabled,
    liveVoiceEnabled:
      typeof patch.liveVoiceEnabled === "boolean" ? patch.liveVoiceEnabled : base.liveVoiceEnabled,
    aiVoiceGuidanceEnabled:
      typeof patch.aiVoiceGuidanceEnabled === "boolean"
        ? patch.aiVoiceGuidanceEnabled
        : base.aiVoiceGuidanceEnabled,
    realtimeVideoAnalysisEnabled:
      typeof patch.realtimeVideoAnalysisEnabled === "boolean"
        ? patch.realtimeVideoAnalysisEnabled
        : base.realtimeVideoAnalysisEnabled,
    requireCameraPermission:
      typeof patch.requireCameraPermission === "boolean"
        ? patch.requireCameraPermission
        : base.requireCameraPermission,
    requireMicrophonePermission:
      typeof patch.requireMicrophonePermission === "boolean"
        ? patch.requireMicrophonePermission
        : base.requireMicrophonePermission,
    sessionDurationLimitSec: clampInt(patch.sessionDurationLimitSec, base.sessionDurationLimitSec, 30, 3600),
    privacyPolicyText: sanitizeString(patch.privacyPolicyText, base.privacyPolicyText, 500),
    recordingAllowed:
      typeof patch.recordingAllowed === "boolean" ? patch.recordingAllowed : base.recordingAllowed,
  };
}

function sanitizeGlobalControls(
  base: SmartFeatureGlobalControls,
  patch: Record<string, any> | undefined,
  updatedBy: string
): SmartFeatureGlobalControls {
  if (!patch || typeof patch !== "object") return { ...base };
  return {
    globalKillSwitch:
      typeof patch.globalKillSwitch === "boolean" ? patch.globalKillSwitch : base.globalKillSwitch,
    globalMaintenanceMode:
      typeof patch.globalMaintenanceMode === "boolean"
        ? patch.globalMaintenanceMode
        : base.globalMaintenanceMode,
    globalMaintenanceMessage: sanitizeString(
      patch.globalMaintenanceMessage,
      base.globalMaintenanceMessage,
      360
    ),
    globalDailyLimitOverride: clampInt(
      patch.globalDailyLimitOverride,
      base.globalDailyLimitOverride,
      0,
      10000
    ),
    updatedAt: nowIso(),
    updatedBy: sanitizeString(updatedBy, "admin", 120),
  };
}

function sanitizeFeaturePatch(
  base: SmartFeatureConfig,
  patch: Record<string, any>,
  updatedBy: string
): SmartFeatureConfig {
  const status =
    typeof patch.status === "string" && VALID_STATUSES.includes(patch.status as SmartFeatureStatus)
      ? (patch.status as SmartFeatureStatus)
      : base.status;
  const accessTier =
    typeof patch.accessTier === "string" && VALID_ACCESS_TIERS.includes(patch.accessTier as SmartFeatureAccessTier)
      ? (patch.accessTier as SmartFeatureAccessTier)
      : base.accessTier;
  const rolloutStage =
    typeof patch.rolloutStage === "string" &&
    VALID_ROLLOUT_STAGES.includes(patch.rolloutStage as SmartFeatureRolloutStage)
      ? (patch.rolloutStage as SmartFeatureRolloutStage)
      : base.rolloutStage;
  const apiProvider =
    typeof patch.apiProvider === "string" && VALID_PROVIDERS.includes(patch.apiProvider)
      ? patch.apiProvider
      : base.apiProvider;
  const allowedPermissions = Array.isArray(patch.allowedPermissions)
    ? Array.from(
        new Set(
          patch.allowedPermissions.filter(
            (p: unknown): p is string => typeof p === "string" && VALID_PERMISSIONS.includes(p)
          )
        )
      )
    : base.allowedPermissions;
  const allowedRoles = Array.isArray(patch.allowedRoles)
    ? Array.from(
        new Set(
          patch.allowedRoles.filter(
            (r: unknown): r is SmartFeatureAllowedRole =>
              typeof r === "string" && VALID_ALLOWED_ROLES.includes(r as SmartFeatureAllowedRole)
          )
        )
      )
    : base.allowedRoles;

  const updated: SmartFeatureConfig = {
    ...base,
    id: base.id,
    category: base.category,
    enabled: typeof patch.enabled === "boolean" ? patch.enabled : base.enabled,
    showInUserSettings:
      typeof patch.showInUserSettings === "boolean" ? patch.showInUserSettings : base.showInUserSettings,
    status,
    accessTier,
    dailyUsageLimit: clampInt(patch.dailyUsageLimit, base.dailyUsageLimit, 0, 10000),
    maxSessionDurationSec: clampInt(
      patch.maxSessionDurationSec,
      base.maxSessionDurationSec,
      30,
      3600
    ),
    aiModel: sanitizeString(patch.aiModel, base.aiModel, 80),
    apiProvider,
    maintenanceMode:
      typeof patch.maintenanceMode === "boolean" ? patch.maintenanceMode : base.maintenanceMode,
    maintenanceMessage: sanitizeString(patch.maintenanceMessage, base.maintenanceMessage, 320),
    rolloutStage,
    rolloutPercent: clampInt(patch.rolloutPercent, base.rolloutPercent, 0, 100),
    allowedRoles: allowedRoles.length ? allowedRoles : ["all"],
    allowedPermissions,
    version: sanitizeString(patch.version, base.version, 32),
    updatedAt: nowIso(),
    updatedBy: sanitizeString(updatedBy, "admin", 120),
  };

  if (base.id === "live_vision") {
    const defaultLv = createDefaultFeatures().live_vision.liveVision!;
    updated.liveVision = sanitizeLiveVisionPolicy(base.liveVision || defaultLv, patch.liveVision);
    updated.maxSessionDurationSec = updated.liveVision.sessionDurationLimitSec;
  }

  return updated;
}

function deterministicBucket(seed: string): number {
  const hash = crypto.createHash("sha256").update(seed).digest();
  return hash[0] % 100; // 0..99
}

function loadState(): StoredSmartFeaturesState {
  const defaults = createDefaultState();
  try {
    const storePath = getReadableStoreFile();
    if (!fs.existsSync(storePath)) {
      return defaults;
    }
    const raw = JSON.parse(fs.readFileSync(storePath, "utf8"));
    const prevSchema = Number(raw?.schemaVersion || 1);
    const mergedFeatures = { ...defaults.features };
    let migrated = prevSchema < SCHEMA_VERSION;

    if (raw?.features && typeof raw.features === "object") {
      for (const id of VALID_SMART_FEATURE_IDS) {
        const stored = raw.features[id];
        if (stored && typeof stored === "object") {
          const isSystemDefault = String(stored.updatedBy || "system") === "system";
          if (prevSchema < SCHEMA_VERSION && isSystemDefault) {
            mergedFeatures[id] = defaults.features[id];
            migrated = true;
          } else {
            mergedFeatures[id] = sanitizeFeaturePatch(
              defaults.features[id],
              stored,
              String(stored.updatedBy || "system")
            );
          }
        } else {
          migrated = true;
        }
      }
    }

    const globalControls =
      raw?.globalControls && typeof raw.globalControls === "object"
        ? sanitizeGlobalControls(
            defaults.globalControls,
            raw.globalControls,
            String(raw.globalControls.updatedBy || "system")
          )
        : defaults.globalControls;

    const state: StoredSmartFeaturesState = {
      schemaVersion: SCHEMA_VERSION,
      globalControls,
      features: mergedFeatures,
      dailyUsage: raw?.dailyUsage && typeof raw.dailyUsage === "object" ? raw.dailyUsage : {},
      logs: Array.isArray(raw?.logs) ? raw.logs.slice(0, MAX_LOGS) : [],
      updatedAt: typeof raw?.updatedAt === "string" ? raw.updatedAt : defaults.updatedAt,
      updatedBy: typeof raw?.updatedBy === "string" ? raw.updatedBy : defaults.updatedBy,
    };

    if (migrated) {
      saveState(state);
    }
    return state;
  } catch {
    return defaults;
  }
}

function saveState(state: StoredSmartFeaturesState): void {
  const cutoff = new Date(Date.now() - 7 * 86400 * 1000).toISOString().slice(0, 10);
  const prunedUsage: Record<string, Record<string, number>> = {};
  for (const [dateKey, map] of Object.entries(state.dailyUsage || {})) {
    if (dateKey >= cutoff && map && typeof map === "object") {
      prunedUsage[dateKey] = map;
    }
  }
  state.dailyUsage = prunedUsage;
  state.logs = state.logs.slice(0, MAX_LOGS);
  const serialized = JSON.stringify(state, null, 2) + "\n";
  try {
    fs.writeFileSync(PRIMARY_STORE_FILE, serialized, "utf8");
  } catch {
    try {
      fs.writeFileSync(FALLBACK_STORE_FILE, serialized, "utf8");
    } catch {
      // ignore read-only fs errors gracefully
    }
  }
}

function pushActivityLog(
  state: StoredSmartFeaturesState,
  entry: Omit<SmartFeatureActivityLog, "id" | "timestamp">
): void {
  state.logs.unshift({
    id: `sf_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
    timestamp: nowIso(),
    ...entry,
  });
  state.logs = state.logs.slice(0, MAX_LOGS);
}

export function isValidSmartFeatureId(id: string): id is SmartFeatureId {
  return VALID_SMART_FEATURE_IDS.includes(id as SmartFeatureId);
}

export function getPublicSmartFeatures(): {
  schemaVersion: number;
  globalControls: SmartFeatureGlobalControls;
  features: Record<SmartFeatureId, SmartFeatureConfig>;
  updatedAt: string;
} {
  const state = loadState();
  const out = {} as Record<SmartFeatureId, SmartFeatureConfig>;
  for (const id of VALID_SMART_FEATURE_IDS) {
    out[id] = {
      ...state.features[id],
      updatedBy: "admin",
    };
  }
  return {
    schemaVersion: state.schemaVersion,
    globalControls: { ...state.globalControls, updatedBy: "admin" },
    features: out,
    updatedAt: state.updatedAt,
  };
}

export function getAdminSmartFeaturesState(limit = 200): {
  schemaVersion: number;
  globalControls: SmartFeatureGlobalControls;
  features: Record<SmartFeatureId, SmartFeatureConfig>;
  logs: SmartFeatureActivityLog[];
  updatedAt: string;
  updatedBy: string;
  todayStats: { totalUses: number; blockedCount: number; errorCount: number };
  perFeatureStats: Record<SmartFeatureId, { uses: number; blocked: number; errors: number }>;
  systemHealth: {
    totalFeatures: number;
    enabledCount: number;
    availableCount: number;
    maintenanceCount: number;
    killSwitchActive: boolean;
    geminiKeyConfigured: boolean;
  };
} {
  const state = loadState();
  const safeLimit = Math.max(10, Math.min(400, Math.round(limit)));
  const todayLogs = state.logs.filter((l) => l.timestamp.startsWith(todayUtcKey()));
  const perFeatureStats = {} as Record<
    SmartFeatureId,
    { uses: number; blocked: number; errors: number }
  >;
  let enabledCount = 0;
  let availableCount = 0;
  let maintenanceCount = 0;

  for (const id of VALID_SMART_FEATURE_IDS) {
    const f = state.features[id];
    if (f.enabled) enabledCount += 1;
    if (f.enabled && f.status === "available" && !f.maintenanceMode) availableCount += 1;
    if (f.maintenanceMode || f.status === "maintenance") maintenanceCount += 1;

    const fLogs = state.logs.filter((l) => l.featureId === id);
    perFeatureStats[id] = {
      uses: fLogs.filter((l) => l.status === "used").length,
      blocked: fLogs.filter((l) => l.status === "blocked").length,
      errors: fLogs.filter((l) => l.status === "error").length,
    };
  }

  const serverGeminiKey = (process.env.GEMINI_API_KEY || "").trim();

  return {
    schemaVersion: state.schemaVersion,
    globalControls: state.globalControls,
    features: state.features,
    logs: state.logs.slice(0, safeLimit),
    updatedAt: state.updatedAt,
    updatedBy: state.updatedBy,
    todayStats: {
      totalUses: todayLogs.filter((l) => l.status === "used").length,
      blockedCount: todayLogs.filter((l) => l.status === "blocked").length,
      errorCount: todayLogs.filter((l) => l.status === "error").length,
    },
    perFeatureStats,
    systemHealth: {
      totalFeatures: VALID_SMART_FEATURE_IDS.length,
      enabledCount,
      availableCount,
      maintenanceCount,
      killSwitchActive: state.globalControls.globalKillSwitch,
      geminiKeyConfigured: Boolean(serverGeminiKey && serverGeminiKey !== "MY_GEMINI_API_KEY"),
    },
  };
}

export function recordSmartFeatureError(
  featureId: SmartFeatureId,
  actorUid: string,
  actorEmail: string,
  reason: string
): void {
  const state = loadState();
  pushActivityLog(state, {
    featureId,
    action: "FEATURE_ERROR",
    actorUid,
    actorEmail,
    status: "error",
    reason: sanitizeString(reason, "AI processing failed", 240),
  });
  saveState(state);
}

export function updateAdminSmartFeature(
  featureId: SmartFeatureId,
  patch: Record<string, any>,
  adminEmail: string
): SmartFeatureConfig {
  const state = loadState();
  const current = state.features[featureId];
  const updated = sanitizeFeaturePatch(current, patch, adminEmail);
  state.features[featureId] = updated;
  state.updatedAt = nowIso();
  state.updatedBy = adminEmail;

  pushActivityLog(state, {
    featureId,
    action: "ADMIN_CONFIG_UPDATED",
    actorUid: "admin",
    actorEmail: adminEmail,
    status: "allowed",
    reason: `enabled=${updated.enabled}, visible=${updated.showInUserSettings}, status=${updated.status}, tier=${updated.accessTier}, limit=${updated.dailyUsageLimit}, rollout=${updated.rolloutStage}/${updated.rolloutPercent}%, maintenance=${updated.maintenanceMode}`,
  });

  saveState(state);
  return updated;
}

export function updateAdminGlobalControls(
  patch: Record<string, any>,
  adminEmail: string
): SmartFeatureGlobalControls {
  const state = loadState();
  const updated = sanitizeGlobalControls(state.globalControls, patch, adminEmail);
  state.globalControls = updated;
  state.updatedAt = nowIso();
  state.updatedBy = adminEmail;

  pushActivityLog(state, {
    featureId: "global",
    action: "GLOBAL_CONTROLS_UPDATED",
    actorUid: "admin",
    actorEmail: adminEmail,
    status: updated.globalKillSwitch ? "blocked" : "allowed",
    reason: `killSwitch=${updated.globalKillSwitch}, globalMaintenance=${updated.globalMaintenanceMode}, limitOverride=${updated.globalDailyLimitOverride}`,
  });

  saveState(state);
  return updated;
}

export function bulkToggleAllSmartFeatures(
  enabled: boolean,
  adminEmail: string
): { updatedCount: number; enabled: boolean } {
  const state = loadState();
  const ts = nowIso();
  for (const id of VALID_SMART_FEATURE_IDS) {
    state.features[id] = {
      ...state.features[id],
      enabled,
      updatedAt: ts,
      updatedBy: adminEmail,
      ...(id === "live_vision" && state.features[id].liveVision
        ? {
            liveVision: {
              ...state.features[id].liveVision!,
              masterEnabled: enabled,
            },
          }
        : {}),
    };
  }
  state.updatedAt = ts;
  state.updatedBy = adminEmail;

  pushActivityLog(state, {
    featureId: "global",
    action: enabled ? "BULK_ENABLE_ALL" : "BULK_DISABLE_ALL",
    actorUid: "admin",
    actorEmail: adminEmail,
    status: "allowed",
    reason: `All ${VALID_SMART_FEATURE_IDS.length} smart features set to enabled=${enabled}`,
  });

  saveState(state);
  return { updatedCount: VALID_SMART_FEATURE_IDS.length, enabled };
}

export function clearSmartFeatureLogs(adminEmail: string): number {
  const state = loadState();
  const count = state.logs.length;
  state.logs = [];
  state.updatedAt = nowIso();
  state.updatedBy = adminEmail;
  saveState(state);
  return count;
}

export interface FeatureAccessResult {
  allowed: boolean;
  feature: SmartFeatureConfig;
  globalControls: SmartFeatureGlobalControls;
  reason?: string;
  usedToday: number;
  remainingToday: number;
  effectiveDailyLimit: number;
  isAdmin: boolean;
}

export function evaluateFeatureAccess(params: {
  featureId: SmartFeatureId;
  actorUid?: string;
  actorEmail?: string;
  isAdmin: boolean;
  isPremiumUser?: boolean;
  consume?: boolean;
  actionLabel?: string;
  consentGiven?: { camera?: boolean; microphone?: boolean };
  cameraFacing?: "user" | "environment";
}): FeatureAccessResult {
  const state = loadState();
  const feature = state.features[params.featureId];
  const gc = state.globalControls;
  const actorUid = params.actorUid || "guest";
  const actorEmail = params.actorEmail || "guest";
  const dateKey = todayUtcKey();
  const usageKey = `${actorUid}::${params.featureId}`;
  const usedToday = state.dailyUsage[dateKey]?.[usageKey] || 0;

  const effectiveLimit =
    gc.globalDailyLimitOverride > 0
      ? feature.dailyUsageLimit > 0
        ? Math.min(feature.dailyUsageLimit, gc.globalDailyLimitOverride)
        : gc.globalDailyLimitOverride
      : feature.dailyUsageLimit;

  const remaining = effectiveLimit === 0 ? 999999 : Math.max(0, effectiveLimit - usedToday);

  const block = (reason: string): FeatureAccessResult => {
    pushActivityLog(state, {
      featureId: params.featureId,
      action: params.actionLabel || (params.consume ? "FEATURE_USE_BLOCKED" : "ACCESS_CHECK_BLOCKED"),
      actorUid,
      actorEmail,
      status: "blocked",
      reason,
    });
    saveState(state);
    return {
      allowed: false,
      feature,
      globalControls: gc,
      reason,
      usedToday,
      remainingToday: remaining,
      effectiveDailyLimit: effectiveLimit,
      isAdmin: params.isAdmin,
    };
  };

  // Global Emergency Kill Switch stops ONLY the 17 AI features (never Login/Firebase/core)
  if (gc.globalKillSwitch && !params.isAdmin) {
    return block(
      "জরুরি Kill Switch সক্রিয় থাকায় সকল Advanced AI Features সাময়িকভাবে বন্ধ রাখা হয়েছে। Login ও চ্যাট হিস্ট্রি স্বাভাবিক আছে।"
    );
  }

  if (gc.globalMaintenanceMode && !params.isAdmin) {
    return block(gc.globalMaintenanceMessage || "সিস্টেম রক্ষণাবেক্ষণ চলছে।");
  }

  if (!feature.enabled) {
    return block("এই ফিচারটি বর্তমানে Admin কর্তৃক বন্ধ রাখা হয়েছে।");
  }

  if ((feature.maintenanceMode || feature.status === "maintenance") && !params.isAdmin) {
    return block(
      feature.maintenanceMessage || "এই ফিচারটিতে রক্ষণাবেক্ষণ (Maintenance Mode) চলছে। পরে চেষ্টা করুন।"
    );
  }

  if (feature.status === "coming_soon" && !params.isAdmin) {
    return block("এই ফিচারটি শীঘ্রই আসছে (Coming Soon)। এখনো ব্যবহারের জন্য উন্মুক্ত নয়।");
  }

  if (feature.status === "in_development" && !params.isAdmin) {
    return block("এই ফিচারটি এখনো উন্নয়নাধীন (In Development)।");
  }

  // Rollout control
  if (!params.isAdmin) {
    if (feature.rolloutStage === "admin_only") {
      return block("এই ফিচারটি বর্তমানে শুধুমাত্র Admin পরীক্ষার জন্য সীমাবদ্ধ।");
    }
    if (feature.rolloutPercent < 100) {
      const bucket = deterministicBucket(`${actorUid}::${params.featureId}`);
      if (bucket >= feature.rolloutPercent) {
        return block("এই ফিচারটি ধাপে ধাপে চালু হচ্ছে (Staged Rollout)। শীঘ্রই আপনার জন্য উন্মুক্ত হবে।");
      }
    }
  }

  // Role-based Feature Access Control
  if (!params.isAdmin) {
    const roles = feature.allowedRoles || ["all"];
    const isLoggedIn = actorUid !== "guest";
    const allowedByRole =
      roles.includes("all") ||
      (roles.includes("logged_in") && isLoggedIn) ||
      (roles.includes("premium") && Boolean(params.isPremiumUser));

    if (!allowedByRole) {
      if (roles.includes("admin") && !roles.includes("logged_in") && !roles.includes("premium")) {
        return block("এই ফিচারটি শুধুমাত্র Admin-এর জন্য অনুমোদিত।");
      }
      if (roles.includes("logged_in") && !isLoggedIn) {
        return block("এই ফিচারটি ব্যবহার করতে অনুগ্রহ করে লগইন করুন।");
      }
      if (roles.includes("premium") && !params.isPremiumUser) {
        return block("এই ফিচারটি শুধুমাত্র Premium ব্যবহারকারীদের জন্য সংরক্ষিত।");
      }
      return block("এই ফিচারে আপনার অ্যাকাউন্টের অ্যাক্সেস নেই।");
    }
  }

  if (feature.accessTier === "premium" && !params.isAdmin && !params.isPremiumUser) {
    return block("এই ফিচারটি শুধুমাত্র Premium ব্যবহারকারীদের জন্য সংরক্ষিত।");
  }

  // Dedicated Live Vision server-side enforcement
  if (params.featureId === "live_vision" && feature.liveVision) {
    const lv = feature.liveVision;
    if (!lv.masterEnabled) {
      return block("Live Vision Master Switch বর্তমানে Admin কর্তৃক বন্ধ আছে।");
    }
    if (params.consume) {
      if (lv.requireCameraPermission && !params.consentGiven?.camera) {
        return block("Live Vision চালুর জন্য ব্যবহারকারীর Camera অনুমতি আবশ্যক।");
      }
      if (lv.requireMicrophonePermission && lv.liveVoiceEnabled && !params.consentGiven?.microphone) {
        return block("Live Voice সহ Live Vision চালুর জন্য Microphone অনুমতি আবশ্যক।");
      }
      if (params.cameraFacing === "user" && !lv.frontCameraEnabled) {
        return block("Front Camera বর্তমানে Admin কর্তৃক নিষ্ক্রিয় করা হয়েছে।");
      }
      if (params.cameraFacing === "environment" && !lv.backCameraEnabled) {
        return block("Back Camera বর্তমানে Admin কর্তৃক নিষ্ক্রিয় করা হয়েছে।");
      }
      if (!lv.frontCameraEnabled && !lv.backCameraEnabled) {
        return block("Front ও Back দুটি ক্যামেরাই Admin কর্তৃক বন্ধ রাখা হয়েছে।");
      }
    }
  }

  if (!params.isAdmin && effectiveLimit > 0 && usedToday >= effectiveLimit) {
    return block(`আজকের দৈনিক ব্যবহার সীমা (${effectiveLimit}) শেষ হয়ে গেছে।`);
  }

  let newUsed = usedToday;
  if (params.consume) {
    if (!state.dailyUsage[dateKey]) state.dailyUsage[dateKey] = {};
    newUsed = usedToday + 1;
    state.dailyUsage[dateKey][usageKey] = newUsed;
    pushActivityLog(state, {
      featureId: params.featureId,
      action: params.actionLabel || "FEATURE_USED",
      actorUid,
      actorEmail,
      status: "used",
      reason: `Usage ${newUsed}/${effectiveLimit === 0 ? "unlimited" : effectiveLimit}`,
    });
  } else {
    pushActivityLog(state, {
      featureId: params.featureId,
      action: params.actionLabel || "ACCESS_CHECK_OK",
      actorUid,
      actorEmail,
      status: "allowed",
      reason: params.isAdmin ? "Admin preview/access granted" : "Policy passed",
    });
  }

  saveState(state);
  const newRemaining = effectiveLimit === 0 ? 999999 : Math.max(0, effectiveLimit - newUsed);
  return {
    allowed: true,
    feature,
    globalControls: gc,
    usedToday: newUsed,
    remainingToday: newRemaining,
    effectiveDailyLimit: effectiveLimit,
    isAdmin: params.isAdmin,
  };
}
