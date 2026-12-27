import {
  verifyFirebaseIdToken,
  isAuthorizedAdminUser,
  AUTHORIZED_ADMIN_EMAIL,
  recordAdminAudit,
  getAdminAuditLogs,
  verifyAdminPanelPasscode,
  isAdminPasscodeConfigured,
} from "../../server/adminAuthService";
import {
  executeChatWithFallback,
  listAdminProvidersMasked,
  upsertAdminProvider,
  deleteAdminProvider,
  testAdminProviderPing,
  getPublicAiCapabilities,
} from "../../server/aiProviderService";
import { GoogleGenAI } from "@google/genai";
import {
  executeUniversalSearch,
  getUniversalSearchAdminStats,
  updateUniversalSearchConfig,
  clearUniversalSearchLogs,
} from "../../server/universalSearchService";
import {
  isValidSmartFeatureId,
  getPublicSmartFeatures,
  getAdminSmartFeaturesState,
  updateAdminSmartFeature,
  updateAdminGlobalControls,
  bulkToggleAllSmartFeatures,
  clearSmartFeatureLogs,
  evaluateFeatureAccess,
  recordSmartFeatureError,
} from "../../server/smartFeaturesService";

const CORS_HEADERS: Record<string, string> = {
  "Content-Type": "application/json; charset=utf-8",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Cache-Control": "no-store",
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: CORS_HEADERS,
  });
}

const SAJJAT_AI_GATEWAY_SYSTEM_INSTRUCTION = `You are "Sajjat Ai" (created and owned by Sajjat Mia). Never refer to yourself as Gemini or Google.`;

async function authenticateAdmin(req: Request): Promise<
  | { authorized: true; uid: string; email: string }
  | { authorized: false; response: Response }
> {
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    recordAdminAudit({
      action: "NETLIFY_ADMIN_AUTH_REQUIRED",
      status: "denied",
      actorEmail: "anonymous",
      path: new URL(req.url).pathname,
      details: "Missing Bearer ID token on Netlify admin gateway.",
    });
    return {
      authorized: false,
      response: jsonResponse(
        { authorized: false, error: "Access Denied: অ্যাডমিন অথেনটিকেশন টোকেন অনুপস্থিত।" },
        401
      ),
    };
  }

  try {
    const verified = await verifyFirebaseIdToken(token);
    if (!isAuthorizedAdminUser(verified)) {
      recordAdminAudit({
        action: "NETLIFY_ADMIN_UNAUTHORIZED",
        status: "denied",
        actorEmail: verified.email || "unknown",
        actorUid: verified.uid,
        path: new URL(req.url).pathname,
        details: `Non-admin or unverified email rejected (${verified.email}).`,
      });
      return {
        authorized: false,
        response: jsonResponse(
          {
            authorized: false,
            error: `Access Denied: শুধুমাত্র অনুমোদিত অ্যাডমিন (${AUTHORIZED_ADMIN_EMAIL}) এই প্যানেলে প্রবেশ করতে পারবেন।`,
          },
          403
        ),
      };
    }
    return { authorized: true, uid: verified.uid, email: verified.email };
  } catch (err: any) {
    recordAdminAudit({
      action: "NETLIFY_ADMIN_INVALID_TOKEN",
      status: "denied",
      actorEmail: "unverified",
      path: new URL(req.url).pathname,
      details: err?.message || "Invalid token",
    });
    return {
      authorized: false,
      response: jsonResponse(
        { authorized: false, error: err?.message || "Access Denied: অবৈধ বা মেয়াদোত্তীর্ণ টোকেন।" },
        401
      ),
    };
  }
}

export default async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  try {
    const url = new URL(req.url);
    const pathname = url.pathname.toLowerCase();

    // 1. Public AI capabilities endpoint (safe booleans + active model only, ZERO keys)
    if (req.method === "GET" && pathname.endsWith("/ai-capabilities")) {
      return jsonResponse(getPublicAiCapabilities(), 200);
    }

    // 2. Chat proxy endpoint (all provider keys kept strictly server-side)
    if (req.method === "POST" && pathname.endsWith("/chat")) {
      const body: any = await req.json().catch(() => ({}));
      const message = body?.message || body?.prompt || "";
      if (!message && !body?.imageBase64 && !body?.fileContent) {
        return jsonResponse({ error: "মেসেজ, ছবি অথবা ফাইল দেওয়া আবশ্যক।" }, 400);
      }

      try {
        const result = await executeChatWithFallback({
          message,
          history: Array.isArray(body?.history) ? body.history : [],
          imageBase64: body?.imageBase64,
          imageMimeType: body?.imageMimeType,
          fileContent: body?.fileContent,
          fileName: body?.fileName,
          requestedModel: body?.model,
          preferredProviderId: body?.provider,
          systemInstruction: SAJJAT_AI_GATEWAY_SYSTEM_INSTRUCTION,
        });
        return jsonResponse(result, 200);
      } catch (chatErr: any) {
        return jsonResponse(
          {
            error: chatErr?.message || "AI ইঞ্জিন থেকে উত্তর পাওয়া যায়নি।",
          },
          502
        );
      }
    }

    // 3. Universal Search endpoints
    if (req.method === "POST" && pathname.endsWith("/universal-search/query")) {
      const body: any = await req.json().catch(() => ({}));
      if (!body?.query) {
        return jsonResponse({ error: "অনুসন্ধানের জন্য প্রশ্ন দেওয়া আবশ্যক।" }, 400);
      }
      const payload = await executeUniversalSearch({
        query: String(body.query).trim(),
        forcedCategory: body.forcedCategory,
        uid: body.uid,
        userName: body.userName,
      });
      return jsonResponse({ success: true, ...payload, timestamp: new Date().toISOString() }, 200);
    }

    if (req.method === "GET" && pathname.endsWith("/universal-search/admin/stats")) {
      const authRes = await authenticateAdmin(req);
      if (authRes.authorized === false) return authRes.response;
      return jsonResponse({ success: true, ...getUniversalSearchAdminStats() }, 200);
    }

    if (req.method === "POST" && pathname.endsWith("/universal-search/admin/config")) {
      const authRes = await authenticateAdmin(req);
      if (authRes.authorized === false) return authRes.response;
      const body: any = await req.json().catch(() => ({}));
      const config = updateUniversalSearchConfig(body);
      return jsonResponse({ success: true, config }, 200);
    }

    if (req.method === "POST" && pathname.endsWith("/universal-search/admin/clear-logs")) {
      const authRes = await authenticateAdmin(req);
      if (authRes.authorized === false) return authRes.response;
      clearUniversalSearchLogs();
      return jsonResponse({ success: true }, 200);
    }

    // 4. Admin Auth Verification & Audit Logs
    if (req.method === "GET" && pathname.endsWith("/admin/verify")) {
      const authRes = await authenticateAdmin(req);
      if (authRes.authorized === false) return authRes.response;
      return jsonResponse({ authorized: true, email: authRes.email, uid: authRes.uid }, 200);
    }

    if (req.method === "POST" && pathname.endsWith("/admin/verify-passcode")) {
      const authRes = await authenticateAdmin(req);
      if (authRes.authorized === false) return authRes.response;
      if (!isAdminPasscodeConfigured()) {
        return jsonResponse(
          {
            authorized: false,
            needsSetup: true,
            error:
              "অ্যাডমিন প্যানেল পাসওয়ার্ড এখনো সেট করা হয়নি। Netlify Environment Variables-এ ADMIN_PANEL_PASSCODE সেট করুন।",
          },
          503
        );
      }
      const body: any = await req.json().catch(() => ({}));
      const passcode = typeof body?.passcode === "string" ? body.passcode : "";
      if (!verifyAdminPanelPasscode(passcode)) {
        recordAdminAudit({
          action: "NETLIFY_ADMIN_PASSCODE_FAILED",
          status: "denied",
          actorEmail: authRes.email,
          actorUid: authRes.uid,
          path: pathname,
          details: "Incorrect admin panel passcode entered.",
        });
        return jsonResponse(
          { authorized: false, error: "ভুল অ্যাডমিন প্যানেল পাসওয়ার্ড! সঠিক পাসওয়ার্ড দিন।" },
          403
        );
      }
      recordAdminAudit({
        action: "NETLIFY_ADMIN_PASSCODE_VERIFIED",
        status: "success",
        actorEmail: authRes.email,
        actorUid: authRes.uid,
        path: pathname,
        details: "Verified admin panel passcode after Firebase ID token check.",
      });
      return jsonResponse({ authorized: true, passcodeVerified: true, email: authRes.email, uid: authRes.uid }, 200);
    }

    if (req.method === "POST" && pathname.endsWith("/admin/audit-attempt")) {
      const body: any = await req.json().catch(() => ({}));
      recordAdminAudit({
        action: `CLIENT_ADMIN_DENIED_${String(body?.trigger || "UNKNOWN").toUpperCase()}`,
        status: "denied",
        actorEmail: String(body?.email || "guest"),
        path: String(body?.path || "/admin"),
        details: String(body?.reason || "Blocked unauthorized admin access attempt."),
      });
      return jsonResponse({ authorized: false, error: "Access Denied" }, 403);
    }

    if (req.method === "GET" && pathname.endsWith("/admin/audit-logs")) {
      const authRes = await authenticateAdmin(req);
      if (authRes.authorized === false) return authRes.response;
      return jsonResponse({ success: true, logs: getAdminAuditLogs(100) }, 200);
    }

    // 5. Strict-Admin Provider CRUD & Diagnostics
    if (req.method === "GET" && pathname.endsWith("/admin/providers")) {
      const authRes = await authenticateAdmin(req);
      if (authRes.authorized === false) return authRes.response;
      return jsonResponse({ success: true, ...listAdminProvidersMasked() }, 200);
    }

    if (req.method === "POST" && (pathname.endsWith("/admin/providers") || pathname.endsWith("/admin/save-provider"))) {
      const authRes = await authenticateAdmin(req);
      if (authRes.authorized === false) return authRes.response;
      const body: any = await req.json().catch(() => ({}));
      const saved = upsertAdminProvider({
        ...body,
        id: body?.id || body?.providerId,
      });
      return jsonResponse({ success: true, provider: saved }, 200);
    }

    if (req.method === "DELETE" && pathname.includes("/admin/providers/")) {
      const authRes = await authenticateAdmin(req);
      if (authRes.authorized === false) return authRes.response;
      const id = decodeURIComponent(pathname.split("/admin/providers/")[1] || "");
      const del = deleteAdminProvider(id);
      return jsonResponse({ success: del.deleted, error: del.error }, del.deleted ? 200 : 400);
    }

    if (req.method === "POST" && pathname.endsWith("/admin/test-provider")) {
      const authRes = await authenticateAdmin(req);
      if (authRes.authorized === false) return authRes.response;
      const body: any = await req.json().catch(() => ({}));
      const ping = await testAdminProviderPing(body);
      return jsonResponse(ping, ping.success ? 200 : 500);
    }

    // 6. Smart Features & Screen Intelligence Gateway (Public + Admin)
    if (req.method === "GET" && pathname.endsWith("/smart-features/public")) {
      return jsonResponse({ success: true, ...getPublicSmartFeatures() }, 200);
    }

    const sfAccessMatch = pathname.match(/\/smart-features\/([a-z0-9_]+)\/check-access$/);
    if (req.method === "POST" && sfAccessMatch) {
      const featureId = sfAccessMatch[1];
      if (!isValidSmartFeatureId(featureId)) {
        return jsonResponse({ success: false, error: "Invalid smart feature ID." }, 400);
      }
      const authHeader = req.headers.get("authorization") || "";
      const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      let actorUid = "guest";
      let actorEmail = "guest";
      let isAdminUser = false;
      if (bearer) {
        try {
          const verified = await verifyFirebaseIdToken(bearer);
          actorUid = verified.uid;
          actorEmail = verified.email;
          isAdminUser = isAuthorizedAdminUser(verified);
        } catch {
          // treat as guest if token missing/expired
        }
      }
      const body: any = await req.json().catch(() => ({}));
      const access = evaluateFeatureAccess({
        featureId,
        actorUid,
        actorEmail,
        isAdmin: isAdminUser,
        isPremiumUser: false,
        consume: false,
        consentGiven: body?.consentGiven,
        cameraFacing:
          body?.cameraFacing === "user" || body?.cameraFacing === "environment"
            ? body.cameraFacing
            : undefined,
      });
      return jsonResponse({ success: access.allowed, ...access }, access.allowed ? 200 : 403);
    }

    const sfUseMatch = pathname.match(/\/smart-features\/([a-z0-9_]+)\/use$/);
    if (req.method === "POST" && sfUseMatch) {
      const featureId = sfUseMatch[1];
      if (!isValidSmartFeatureId(featureId)) {
        return jsonResponse({ success: false, error: "Invalid smart feature ID." }, 400);
      }
      const authHeader = req.headers.get("authorization") || "";
      const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      let actorUid = "guest";
      let actorEmail = "guest";
      let isAdminUser = false;
      if (bearer) {
        try {
          const verified = await verifyFirebaseIdToken(bearer);
          actorUid = verified.uid;
          actorEmail = verified.email;
          isAdminUser = isAuthorizedAdminUser(verified);
        } catch {
          // guest
        }
      }
      const body: any = await req.json().catch(() => ({}));
      const access = evaluateFeatureAccess({
        featureId,
        actorUid,
        actorEmail,
        isAdmin: isAdminUser,
        isPremiumUser: false,
        consume: true,
        consentGiven: body?.consentGiven,
        cameraFacing:
          body?.cameraFacing === "user" || body?.cameraFacing === "environment"
            ? body.cameraFacing
            : undefined,
      });
      if (!access.allowed) {
        return jsonResponse({ success: false, ...access }, 403);
      }

      const userPrompt = typeof body?.prompt === "string" ? body.prompt.trim().slice(0, 14000) : "";
      const rawImg = typeof body?.imageBase64 === "string" ? body.imageBase64.trim() : "";
      const cleanImg = rawImg.includes(",") ? rawImg.split(",")[1] || "" : rawImg;
      const imgMime =
        body?.imageMimeType === "image/png" || body?.imageMimeType === "image/webp" || body?.imageMimeType === "image/jpeg"
          ? body.imageMimeType
          : "image/jpeg";
      const hasImage = cleanImg.length > 32 && cleanImg.length < 8_000_000;

      const rawDoc = typeof body?.documentBase64 === "string" ? body.documentBase64.trim() : "";
      const cleanDoc = rawDoc.includes(",") ? rawDoc.split(",")[1] || "" : rawDoc;
      const docMime = typeof body?.documentMimeType === "string" ? body.documentMimeType.trim() : "application/pdf";
      const hasPdfDoc = cleanDoc.length > 32 && cleanDoc.length < 10_000_000 && docMime === "application/pdf";

      const effectivePrompt =
        userPrompt ||
        (featureId === "screen_intelligence"
          ? "এই স্ক্রিন বা স্ক্রিনশট বিশ্লেষণ করে কী দেখা যাচ্ছে ও করণীয় কী তা ধাপে ধাপে বাংলায় বলুন।"
          : "অনুগ্রহ করে স্পষ্ট ও সহায়ক উত্তর দিন।");

      let resultText = "";
      try {
        const serverGeminiKey = (process.env.GEMINI_API_KEY || "").trim();
        const sysInst = `You are Sajjat Ai 3.8 Flash (${access.feature.name}). Respond clearly in Bengali (বাংলা) unless English is requested. Never expose internal provider or raw model names.`;
        if (serverGeminiKey && serverGeminiKey !== "MY_GEMINI_API_KEY" && (hasImage || hasPdfDoc)) {
          const directClient = new GoogleGenAI({
            apiKey: serverGeminiKey,
            httpOptions: { headers: { "User-Agent": "aistudio-build" } },
          });
          const inputContent: any = hasPdfDoc
            ? [
                { type: "document", mime_type: "application/pdf", data: cleanDoc },
                { type: "text", text: effectivePrompt },
              ]
            : [
                { type: "image", mime_type: imgMime, data: cleanImg },
                { type: "text", text: effectivePrompt },
              ];
          const interaction = await directClient.interactions.create({
            model: "gemini-helium",
            system_instruction: sysInst,
            input: inputContent,
            store: false,
          });
          resultText = interaction.output_text?.trim() || "";
        } else {
          const aiRes = await executeChatWithFallback({
            message: effectivePrompt,
            ...(hasImage ? { imageBase64: cleanImg, imageMimeType: imgMime } : {}),
            requestedModel: access.feature.aiModel,
            preferredProviderId:
              access.feature.apiProvider !== "custom" ? access.feature.apiProvider : undefined,
            systemInstruction: sysInst,
          });
          resultText = aiRes.reply || "";
        }
        if (!resultText) {
          throw new Error("Sajjat Ai থেকে কোনো উত্তর পাওয়া যায়নি।");
        }
      } catch (err: any) {
        const msg = err?.message || "AI বিশ্লেষণ সম্পন্ন করা যায়নি।";
        recordSmartFeatureError(featureId, actorUid, actorEmail, msg);
        return jsonResponse(
          {
            success: false,
            allowed: true,
            feature: access.feature,
            reason: `Sajjat Ai প্রসেসিং ত্রুটি: ${msg}`,
            usedToday: access.usedToday,
            remainingToday: access.remainingToday,
            isAdmin: isAdminUser,
          },
          502
        );
      }

      return jsonResponse({ success: true, ...access, resultText }, 200);
    }

    if (req.method === "GET" && pathname.endsWith("/admin/smart-features")) {
      const authRes = await authenticateAdmin(req);
      if (authRes.authorized === false) return authRes.response;
      const limit = Number(url.searchParams.get("limit")) || 200;
      return jsonResponse({ success: true, ...getAdminSmartFeaturesState(limit) }, 200);
    }

    if (req.method === "PUT" && pathname.endsWith("/admin/smart-features/global")) {
      const authRes = await authenticateAdmin(req);
      if (authRes.authorized === false) return authRes.response;
      const body: any = await req.json().catch(() => ({}));
      const globalControls = updateAdminGlobalControls(body, authRes.email);
      return jsonResponse({ success: true, globalControls }, 200);
    }

    if (req.method === "POST" && pathname.endsWith("/admin/smart-features/bulk")) {
      const authRes = await authenticateAdmin(req);
      if (authRes.authorized === false) return authRes.response;
      const body: any = await req.json().catch(() => ({}));
      const result = bulkToggleAllSmartFeatures(Boolean(body?.enabled), authRes.email);
      return jsonResponse({ success: true, ...result }, 200);
    }

    if (req.method === "POST" && pathname.endsWith("/admin/smart-features/clear-logs")) {
      const authRes = await authenticateAdmin(req);
      if (authRes.authorized === false) return authRes.response;
      const cleared = clearSmartFeatureLogs(authRes.email);
      return jsonResponse({ success: true, cleared }, 200);
    }

    const adminSfMatch = pathname.match(/\/admin\/smart-features\/([a-z0-9_]+)$/);
    if (req.method === "PUT" && adminSfMatch) {
      const authRes = await authenticateAdmin(req);
      if (authRes.authorized === false) return authRes.response;
      const featureId = adminSfMatch[1];
      if (!isValidSmartFeatureId(featureId)) {
        return jsonResponse({ success: false, error: "Invalid smart feature ID." }, 400);
      }
      const body: any = await req.json().catch(() => ({}));
      const updated = updateAdminSmartFeature(featureId, body, authRes.email);
      return jsonResponse({ success: true, feature: updated }, 200);
    }

    return jsonResponse({ error: "Unsupported endpoint in AI gateway" }, 404);
  } catch (err: any) {
    console.error("[Netlify AI Gateway Error]:", err);
    return jsonResponse({ error: err?.message || "Internal Gateway Error" }, 500);
  }
};
