import fs from "fs";
import path from "path";

export interface ResourceIntegrityPolicy {
  packageName: string;
  versionCode: number;
  versionName: string;
  expectedResourcesArscSha256: string;
  expectedReleaseCertSha256: string;
  enforceMode: "monitor" | "strict";
  notes: string;
  updatedBy: string;
  updatedAt: string;
}

export interface TamperAlertEntry {
  id: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  actualArscSha256: string;
  expectedArscSha256: string;
  actualCertSha256: string;
  arscIntegrityValid: boolean;
  signatureValid: boolean;
  debuggableFlagTampered: boolean;
  summary: string;
  ip: string;
  userAgent: string;
  receivedAt: string;
}

interface ResourceIntegrityStore {
  policy: ResourceIntegrityPolicy;
  tamperAlerts: TamperAlertEntry[];
}

const STORE_PATH = path.resolve(process.cwd(), ".sajjat-resource-integrity.json");
const MAX_ALERTS = 250;
const SHA256_RE = /^[a-fA-F0-9]{64}$/;
const ALLOWED_PLACEHOLDERS = new Set([
  "CONFIGURE_IN_CI_OR_KEYSTORE",
  "VERIFY_VIA_CI_MANIFEST",
]);

// Simple per-IP rate limiter for public tamper reporting (max 20 req / 60s)
const reportBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkTamperReportRateLimit(ip: string): boolean {
  const key = (ip || "unknown").slice(0, 64);
  const now = Date.now();
  const bucket = reportBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    reportBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= 20) {
    return false;
  }
  bucket.count += 1;
  return true;
}

function getDefaultStore(): ResourceIntegrityStore {
  return {
    policy: {
      packageName: "com.sajjat.ai",
      versionCode: 1,
      versionName: "1.0",
      expectedResourcesArscSha256: "VERIFY_VIA_CI_MANIFEST",
      expectedReleaseCertSha256: "CONFIGURE_IN_CI_OR_KEYSTORE",
      enforceMode: "monitor",
      notes: "Initial baseline created before first signed Release APK build.",
      updatedBy: "system",
      updatedAt: new Date().toISOString(),
    },
    tamperAlerts: [],
  };
}

function readStore(): ResourceIntegrityStore {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, "utf8"));
      if (parsed && parsed.policy && Array.isArray(parsed.tamperAlerts)) {
        return parsed as ResourceIntegrityStore;
      }
    }
  } catch {
    // Fall back safely to default store if unreadable
  }
  return getDefaultStore();
}

function writeStore(store: ResourceIntegrityStore): void {
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
}

function sanitizeSha256OrPlaceholder(
  input: unknown,
  fallback: string,
  casing: "lower" | "upper"
): string {
  if (typeof input !== "string") return fallback;
  const cleaned = input.trim().replace(/:/g, "");
  if (!cleaned) return fallback;
  if (ALLOWED_PLACEHOLDERS.has(cleaned.toUpperCase())) {
    return cleaned.toUpperCase();
  }
  if (!SHA256_RE.test(cleaned)) {
    throw new Error("Invalid SHA-256 fingerprint format (expected 64 hex characters).");
  }
  return casing === "lower" ? cleaned.toLowerCase() : cleaned.toUpperCase();
}

export function getPublicIntegrityPolicy(): Omit<
  ResourceIntegrityPolicy,
  "updatedBy" | "notes"
> {
  const { policy } = readStore();
  return {
    packageName: policy.packageName,
    versionCode: policy.versionCode,
    versionName: policy.versionName,
    expectedResourcesArscSha256: policy.expectedResourcesArscSha256,
    expectedReleaseCertSha256: policy.expectedReleaseCertSha256,
    enforceMode: policy.enforceMode,
    updatedAt: policy.updatedAt,
  };
}

export function getAdminIntegrityState(limit = 100): {
  policy: ResourceIntegrityPolicy;
  tamperAlerts: TamperAlertEntry[];
  totalAlerts: number;
} {
  const store = readStore();
  const safeLimit = Math.max(1, Math.min(MAX_ALERTS, Number(limit) || 100));
  return {
    policy: store.policy,
    tamperAlerts: store.tamperAlerts.slice(0, safeLimit),
    totalAlerts: store.tamperAlerts.length,
  };
}

export function updateIntegrityPolicy(
  input: Record<string, unknown>,
  actorEmail: string
): ResourceIntegrityPolicy {
  const store = readStore();
  const current = store.policy;

  const pkg =
    typeof input.packageName === "string" && input.packageName.trim()
      ? input.packageName.trim().slice(0, 120)
      : current.packageName;
  if (pkg !== "com.sajjat.ai") {
    throw new Error("Only package com.sajjat.ai is allowed for this policy.");
  }

  const versionCode =
    input.versionCode !== undefined
      ? Math.max(1, Math.floor(Number(input.versionCode) || current.versionCode))
      : current.versionCode;
  const versionName =
    typeof input.versionName === "string" && input.versionName.trim()
      ? input.versionName.trim().slice(0, 32)
      : current.versionName;
  const enforceMode = input.enforceMode === "strict" ? "strict" : "monitor";
  const notes =
    typeof input.notes === "string" ? input.notes.trim().slice(0, 500) : current.notes;

  const updated: ResourceIntegrityPolicy = {
    packageName: pkg,
    versionCode,
    versionName,
    expectedResourcesArscSha256: sanitizeSha256OrPlaceholder(
      input.expectedResourcesArscSha256,
      current.expectedResourcesArscSha256,
      "lower"
    ),
    expectedReleaseCertSha256: sanitizeSha256OrPlaceholder(
      input.expectedReleaseCertSha256,
      current.expectedReleaseCertSha256,
      "upper"
    ),
    enforceMode,
    notes,
    updatedBy: actorEmail,
    updatedAt: new Date().toISOString(),
  };

  store.policy = updated;
  writeStore(store);
  return updated;
}

export function recordTamperAlert(
  input: Record<string, unknown>,
  ip: string,
  userAgent: string
): TamperAlertEntry {
  const store = readStore();
  const cleanHash = (val: unknown) =>
    typeof val === "string"
      ? val
          .trim()
          .replace(/[^a-fA-F0-9:_-]/g, "")
          .slice(0, 96)
      : "";

  const entry: TamperAlertEntry = {
    id: `tamper_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    packageName: String(input.packageName || "").trim().slice(0, 120) || "unknown",
    versionName: String(input.versionName || "").trim().slice(0, 32) || "unknown",
    versionCode: Math.max(0, Math.floor(Number(input.versionCode) || 0)),
    actualArscSha256: cleanHash(input.actualArscSha256),
    expectedArscSha256: cleanHash(input.expectedArscSha256),
    actualCertSha256: cleanHash(input.actualCertSha256),
    arscIntegrityValid: Boolean(input.arscIntegrityValid),
    signatureValid: Boolean(input.signatureValid),
    debuggableFlagTampered: Boolean(input.debuggableFlagTampered),
    summary: String(input.summary || "Integrity mismatch reported").trim().slice(0, 400),
    ip: String(ip || "unknown").slice(0, 64),
    userAgent: String(userAgent || "").slice(0, 160),
    receivedAt: new Date().toISOString(),
  };

  store.tamperAlerts.unshift(entry);
  if (store.tamperAlerts.length > MAX_ALERTS) {
    store.tamperAlerts.length = MAX_ALERTS;
  }
  writeStore(store);
  return entry;
}

export function clearTamperAlerts(): number {
  const store = readStore();
  const cleared = store.tamperAlerts.length;
  store.tamperAlerts = [];
  writeStore(store);
  return cleared;
}
