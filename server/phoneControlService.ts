import { GoogleGenAI } from "@google/genai";

export type PhoneControlRuntime = "node-server" | "netlify-function";

export interface PhoneControlStatusResult {
  ok: boolean;
  configured: boolean;
  runtime: PhoneControlRuntime;
  liveWsSupported: boolean;
  model: string;
  liveModel: string;
  message: string;
  setupGuide: {
    envVarName: string;
    netlifySteps: string[];
    aiStudioSteps: string[];
  } | null;
  timestamp: string;
}

export interface ScreenAnalysisResult {
  success: boolean;
  errorCode?: "MISSING_API_KEY" | "INVALID_INPUT" | "API_ERROR";
  error?: string;
  model?: string;
  analysis?: {
    summary: string;
    whatIsOnScreen: string;
    nextSteps: string[];
    suggestedActionLabel: string;
    safetyNote?: string;
  };
  timestamp: string;
}

export interface VoiceCommandResult {
  success: boolean;
  errorCode?: "MISSING_API_KEY" | "INVALID_INPUT" | "API_ERROR";
  error?: string;
  model?: string;
  result?: {
    intent: "open_app" | "phone_search" | "analyze_screen" | "chat";
    appKey?: string;
    searchTopic?: string;
    spokenReply: string;
    steps: string[];
    limitationNote?: string;
  };
  timestamp: string;
}

export interface VoiceAudioCommandResult extends VoiceCommandResult {
  transcript?: string;
}

const PHONE_CONTROL_MODEL = "gemini-3.5-flash-lite";
const PHONE_LIVE_MODEL = "gemini-4-live";
const FALLBACK_MODELS = ["gemini-3.5-flash-lite", "gemini-4-hydrogen"];
const MODEL_TIMEOUT_MS = 14000;

function getServerGeminiKey(overrideKey?: string): string {
  const candidate = (overrideKey || process.env.GEMINI_API_KEY || "").trim();
  if (!candidate || candidate === "MY_GEMINI_API_KEY" || candidate.length < 6) return "";
  return candidate;
}

function createInteractionsClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function parseJsonResponseSafely(rawText: string): any {
  const trimmed = rawText.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(unfenced);
}

export function getPhoneControlStatus(
  runtime: PhoneControlRuntime,
  apiKeyOverride?: string
): PhoneControlStatusResult {
  const apiKey = getServerGeminiKey(apiKeyOverride);
  const configured = apiKey.length > 5 && apiKey !== "MY_GEMINI_API_KEY";

  return {
    ok: true,
    configured,
    runtime,
    liveWsSupported: runtime === "node-server",
    model: PHONE_CONTROL_MODEL,
    liveModel: PHONE_LIVE_MODEL,
    message: configured
      ? runtime === "node-server"
        ? "Sajjat Ai Mobile Control সার্ভার ও লাইভ ভয়েস সংযোগের জন্য প্রস্তুত।"
        : "Netlify Function ব্যাকএন্ড সংযুক্ত (ভয়েস ও স্ক্রিন বিশ্লেষণ প্রস্তুত; লাইভ WebSocket-এর জন্য স্মার্ট ভয়েস লুপ ব্যবহৃত হবে)।"
      : "সার্ভারে এআই API Key পাওয়া যায়নি। এনভায়রনমেন্ট ভেরিয়েবল কনফিগার করুন।",
    setupGuide: configured
      ? null
      : {
          envVarName: "GEMINI_API_KEY",
          netlifySteps: [
            "Netlify Dashboard-এ আপনার প্রজেক্ট খুলে Site configuration → Environment variables-এ যান।",
            "Add a variable বাটনে ক্লিক করে Key হিসেবে API Key কনফিগার করুন।",
            "Save করার পর Deploys ট্যাব থেকে Trigger deploy → Deploy site দিন।",
          ],
          aiStudioSteps: [
            "Google AI Studio বা প্রজেক্ট Secrets প্যানেলে প্রয়োজনীয় API Key সেট করুন।",
          ],
        },
    timestamp: new Date().toISOString(),
  };
}

export async function analyzeScreenWithGemini(params: {
  imageBase64: string;
  mimeType?: string;
  question?: string;
  language?: "bn" | "en";
  apiKeyOverride?: string;
}): Promise<ScreenAnalysisResult> {
  const apiKey = getServerGeminiKey(params.apiKeyOverride);
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return {
      success: false,
      errorCode: "MISSING_API_KEY",
      error: "সার্ভারে এআই API Key সেট করা নেই। Netlify Environment Variables-এ যোগ করে পুনরায় ডিপ্লয় করুন।",
      timestamp: new Date().toISOString(),
    };
  }

  const rawImage = (params.imageBase64 || "").trim();
  if (!rawImage) {
    return {
      success: false,
      errorCode: "INVALID_INPUT",
      error: "বিশ্লেষণের জন্য স্ক্রিন ফ্রেম বা স্ক্রিনশট পাওয়া যায়নি।",
      timestamp: new Date().toISOString(),
    };
  }

  const dataUrlMatch = rawImage.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  const mimeType = dataUrlMatch?.[1] || params.mimeType || "image/jpeg";
  const cleanBase64 = dataUrlMatch?.[2] || rawImage;

  const userQuestion = (params.question || "").trim();
  const promptText = `You are "Sajjat Ai Mobile Control" screen assistant created by Sajjat Mia.
Analyze the user's shared screen or uploaded screenshot carefully.
${userQuestion ? `User's specific question: "${userQuestion}"` : "Explain what is visible on the screen right now and guide the user on what to do next."}

Rules:
- Respond strictly in clear, natural Bengali (বাংলা) so anyone can easily understand.
- Describe what app, page, buttons, inputs, errors, or menus are visible.
- Provide 2 to 4 practical, step-by-step actions telling the user exactly where to click/tap or what to do next.
- Never invent UI elements that are not visible in the image.
- If sensitive data like passwords, OTP, or bank card numbers appear, warn the user gently in safetyNote.`;

  const ai = createInteractionsClient(apiKey);
  let lastError: any = null;

  for (const modelName of FALLBACK_MODELS) {
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: modelName,
          input: [
            {
              type: "image",
              mime_type: mimeType,
              data: cleanBase64,
            },
            {
              type: "text",
              text: promptText,
            },
          ],
          store: false,
          ...(modelName === "gemini-4-hydrogen"
            ? { generation_config: { thinking_level: "low" as const } }
            : {}),
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                summary: {
                  type: "string",
                  description: "1-2 short sentences in Bengali summarizing the screen for voice playback.",
                },
                whatIsOnScreen: {
                  type: "string",
                  description: "Detailed clear Bengali explanation of what is shown on the screen.",
                },
                nextSteps: {
                  type: "array",
                  items: { type: "string" },
                  description: "Step-by-step instructions in Bengali on where to click/tap next.",
                },
                suggestedActionLabel: {
                  type: "string",
                  description: "Short Bengali label for the primary next click/tap action.",
                },
                safetyNote: {
                  type: "string",
                  description: "Optional Bengali privacy/safety warning if sensitive fields are visible, else empty string.",
                },
              },
              required: ["summary", "whatIsOnScreen", "nextSteps", "suggestedActionLabel"],
            },
          },
        }),
        MODEL_TIMEOUT_MS,
        `Screen analyze (${modelName})`
      );

      const rawText = interaction.output_text?.trim() || "";
      if (rawText) {
        const parsed = parseJsonResponseSafely(rawText);
        return {
          success: true,
          model: modelName,
          analysis: {
            summary: String(parsed.summary || "স্ক্রিন বিশ্লেষণ সম্পন্ন হয়েছে।"),
            whatIsOnScreen: String(parsed.whatIsOnScreen || parsed.summary || ""),
            nextSteps: Array.isArray(parsed.nextSteps)
              ? parsed.nextSteps.map((s: any) => String(s)).filter(Boolean)
              : [],
            suggestedActionLabel: String(parsed.suggestedActionLabel || ""),
            safetyNote: parsed.safetyNote ? String(parsed.safetyNote) : undefined,
          },
          timestamp: new Date().toISOString(),
        };
      }
    } catch (err: any) {
      lastError = err;
      console.warn(`[Phone Control Analyze] Model ${modelName} error:`, err?.message || err);
    }
  }

  return {
    success: false,
    errorCode: "API_ERROR",
    error: lastError?.message || "Sajjat Ai দিয়ে স্ক্রিন বিশ্লেষণ করতে সমস্যা হয়েছে।",
    timestamp: new Date().toISOString(),
  };
}

export async function processPhoneVoiceCommand(params: {
  text: string;
  language?: "bn" | "en";
  hasScreenShare?: boolean;
  history?: Array<{ role: "user" | "assistant"; text: string }>;
  apiKeyOverride?: string;
}): Promise<VoiceCommandResult> {
  const apiKey = getServerGeminiKey(params.apiKeyOverride);
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return {
      success: false,
      errorCode: "MISSING_API_KEY",
      error: "সার্ভারে এআই API Key সেট করা নেই। Netlify Environment Variables-এ যোগ করুন।",
      timestamp: new Date().toISOString(),
    };
  }

  const userText = (params.text || "").trim();
  if (!userText) {
    return {
      success: false,
      errorCode: "INVALID_INPUT",
      error: "কোনো ভয়েস বা টেক্সট নির্দেশ পাওয়া যায়নি।",
      timestamp: new Date().toISOString(),
    };
  }

  const historyContext = (params.history || [])
    .slice(-4)
    .map((h) => `${h.role === "user" ? "User" : "Sajjat AI"}: ${h.text}`)
    .join("\n");

  const prompt = `You are "Sajjat AI" — a helpful voice & phone guidance assistant inside the Sajjat Ai web app (created by Sajjat Mia). Never refer to yourself as Gemini or Google.
Analyze the user's spoken/typed command and classify the intent accurately.

Available intents:
1. "open_app": When user wants to open an app (e.g. "Open WhatsApp", "হোয়াটসঅ্যাপ খোলো", "Open Facebook", "ফেসবুক চালাও", "IMO খোলো", "TikTok খোলো", "YouTube খোলো", "Gmail", "Maps", "Telegram", "Instagram", "Messenger", "Settings", "Phone", "Play Store"). Set appKey to lowercase canonical name like "whatsapp", "facebook", "imo", "tiktok", "youtube", "messenger", "instagram", "telegram", "gmail", "maps", "playstore", "settings", "phone", or the app name.
2. "phone_search": When user asks where to find a phone setting or app on Android/iPhone or Facebook settings. Never claim a web browser can click inside third-party Android apps directly; give clear manual steps and put an honest limitation note in limitationNote.
3. "analyze_screen": When user asks to check, read, or guide them on their screen.
4. "chat": Any general question, greeting, conversation, study/coding help, or daily assistance.

${historyContext ? `Recent conversation:\n${historyContext}\n` : ""}
Screen share active right now: ${params.hasScreenShare ? "Yes" : "No"}
Preferred reply language: ${params.language === "en" ? "English (with Bangla support if user spoke Bangla)" : "Natural Bengali (বাংলা)"}

User command: "${userText}"`;

  const ai = createInteractionsClient(apiKey);
  let lastError: any = null;

  for (const modelName of FALLBACK_MODELS) {
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: modelName,
          input: prompt,
          store: false,
          ...(modelName === "gemini-4-hydrogen"
            ? { generation_config: { thinking_level: "low" as const } }
            : {}),
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                intent: {
                  type: "string",
                  description: 'One of: "open_app", "phone_search", "analyze_screen", "chat"',
                },
                appKey: {
                  type: "string",
                  description: "Canonical lowercase app name if intent is open_app, else empty string.",
                },
                searchTopic: {
                  type: "string",
                  description: "Setting or app topic if intent is phone_search, else empty string.",
                },
                spokenReply: {
                  type: "string",
                  description: "Concise natural reply (1-3 sentences) suitable to be read aloud via SpeechSynthesis.",
                },
                steps: {
                  type: "array",
                  items: { type: "string" },
                  description: "Optional step-by-step instructions.",
                },
                limitationNote: {
                  type: "string",
                  description: "Honest web limitation notice when phone_search or system control is requested, else empty string.",
                },
              },
              required: ["intent", "spokenReply", "steps"],
            },
          },
        }),
        MODEL_TIMEOUT_MS,
        `Voice command (${modelName})`
      );

      const rawText = interaction.output_text?.trim() || "";
      if (rawText) {
        const parsed = parseJsonResponseSafely(rawText);
        const validIntents = ["open_app", "phone_search", "analyze_screen", "chat"];
        const intent = validIntents.includes(parsed.intent) ? parsed.intent : "chat";

        return {
          success: true,
          model: modelName,
          result: {
            intent,
            appKey: parsed.appKey ? String(parsed.appKey).toLowerCase().trim() : undefined,
            searchTopic: parsed.searchTopic ? String(parsed.searchTopic).trim() : undefined,
            spokenReply: String(parsed.spokenReply || "আমি আপনার নির্দেশটি বুঝতে পেরেছি।"),
            steps: Array.isArray(parsed.steps)
              ? parsed.steps.map((s: any) => String(s)).filter(Boolean)
              : [],
            limitationNote: parsed.limitationNote ? String(parsed.limitationNote) : undefined,
          },
          timestamp: new Date().toISOString(),
        };
      }
    } catch (err: any) {
      lastError = err;
      console.warn(`[Phone Control Voice] Model ${modelName} error:`, err?.message || err);
    }
  }

  return {
    success: false,
    errorCode: "API_ERROR",
    error: lastError?.message || "ভয়েস নির্দেশ প্রসেস করতে সমস্যা হয়েছে।",
    timestamp: new Date().toISOString(),
  };
}

export async function processPhoneVoiceAudioCommand(params: {
  audioBase64: string;
  mimeType?: string;
  language?: "bn" | "en";
  hasScreenShare?: boolean;
  history?: Array<{ role: "user" | "assistant"; text: string }>;
  apiKeyOverride?: string;
}): Promise<VoiceAudioCommandResult> {
  const apiKey = getServerGeminiKey(params.apiKeyOverride);
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return {
      success: false,
      errorCode: "MISSING_API_KEY",
      error: "সার্ভারে এআই API Key সেট করা নেই। Netlify Environment Variables-এ যোগ করুন।",
      timestamp: new Date().toISOString(),
    };
  }

  const rawAudio = (params.audioBase64 || "").trim();
  if (!rawAudio) {
    return {
      success: false,
      errorCode: "INVALID_INPUT",
      error: "অডিও ডেটা পাওয়া যায়নি।",
      timestamp: new Date().toISOString(),
    };
  }

  const dataUrlMatch = rawAudio.match(/^data:(audio\/[a-zA-Z0-9.+-]+)(?:;[^,]*)?,(.+)$/);
  const mimeType = dataUrlMatch?.[1] || params.mimeType || "audio/webm";
  const cleanBase64 = dataUrlMatch?.[2] || rawAudio;

  const historyContext = (params.history || [])
    .slice(-4)
    .map((h) => `${h.role === "user" ? "User" : "Sajjat AI"}: ${h.text}`)
    .join("\n");

  const prompt = `You are "Sajjat AI", a friendly, intelligent real-time voice assistant created and owned by Sajjat Mia.
Listen carefully to the user's spoken audio clip.
1. Transcribe accurately what the user said in "transcript" (in Bengali or English as spoken).
2. Classify the intent ("open_app", "phone_search", "analyze_screen", or "chat") and produce a concise, warm, natural "spokenReply" (1-3 sentences) suitable to be read aloud via voice synthesis.
${historyContext ? `\nRecent conversation:\n${historyContext}\n` : ""}
Screen share active right now: ${params.hasScreenShare ? "Yes" : "No"}
Preferred reply language: ${params.language === "en" ? "English (with Bangla support if user spoke Bangla)" : "Natural Bengali (বাংলা)"}`;

  const ai = createInteractionsClient(apiKey);
  let lastError: any = null;

  for (const modelName of FALLBACK_MODELS) {
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: modelName,
          input: [
            {
              type: "audio",
              mime_type: mimeType,
              data: cleanBase64,
            },
            {
              type: "text",
              text: prompt,
            },
          ],
          store: false,
          ...(modelName === "gemini-4-hydrogen"
            ? { generation_config: { thinking_level: "low" as const } }
            : {}),
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                transcript: {
                  type: "string",
                  description: "Accurate transcription of what the user said in the audio.",
                },
                intent: {
                  type: "string",
                  description: 'One of: "open_app", "phone_search", "analyze_screen", "chat"',
                },
                appKey: { type: "string" },
                searchTopic: { type: "string" },
                spokenReply: {
                  type: "string",
                  description: "Concise natural voice reply (1-3 sentences) in Bengali or English.",
                },
                steps: {
                  type: "array",
                  items: { type: "string" },
                },
                limitationNote: { type: "string" },
              },
              required: ["transcript", "intent", "spokenReply", "steps"],
            },
          },
        }),
        MODEL_TIMEOUT_MS,
        `Voice audio (${modelName})`
      );

      const rawText = interaction.output_text?.trim() || "";
      if (rawText) {
        const parsed = parseJsonResponseSafely(rawText);
        const validIntents = ["open_app", "phone_search", "analyze_screen", "chat"];
        const intent = validIntents.includes(parsed.intent) ? parsed.intent : "chat";

        return {
          success: true,
          model: modelName,
          transcript: String(parsed.transcript || "").trim(),
          result: {
            intent,
            appKey: parsed.appKey ? String(parsed.appKey).toLowerCase().trim() : undefined,
            searchTopic: parsed.searchTopic ? String(parsed.searchTopic).trim() : undefined,
            spokenReply: String(parsed.spokenReply || "আমি আপনার কথা বুঝতে পেরেছি।"),
            steps: Array.isArray(parsed.steps)
              ? parsed.steps.map((s: any) => String(s)).filter(Boolean)
              : [],
            limitationNote: parsed.limitationNote ? String(parsed.limitationNote) : undefined,
          },
          timestamp: new Date().toISOString(),
        };
      }
    } catch (err: any) {
      lastError = err;
      console.warn(`[Phone Control Voice Audio] Model ${modelName} error:`, err?.message || err);
    }
  }

  return {
    success: false,
    errorCode: "API_ERROR",
    error: lastError?.message || "ভয়েস অডিও প্রসেস করতে সমস্যা হয়েছে।",
    timestamp: new Date().toISOString(),
  };
}
