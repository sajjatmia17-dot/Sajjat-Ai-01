/**
 * User-controlled local persistence store for Sajjat Ai Advanced Features.
 * All data stays in the user's own browser localStorage and can be reviewed, edited, or deleted anytime.
 */

export interface PlannerTaskItem {
  id: string;
  title: string;
  priority: "high" | "medium" | "low";
  dueTime?: string;
  completed: boolean;
  createdAt: string;
}

export interface SmartMemoryItem {
  id: string;
  label: string;
  content: string;
  approved: boolean;
  updatedAt: string;
}

export interface KnowledgeDocItem {
  id: string;
  title: string;
  category: string;
  content: string;
  sourceLabel: string;
  createdAt: string;
}

export interface TravelChecklistItem {
  id: string;
  destination: string;
  text: string;
  done: boolean;
}

export interface WorkflowRuleItem {
  id: string;
  name: string;
  triggerLabel: string;
  actionSummary: string;
  enabled: boolean;
  requiresConfirmation: boolean;
  lastRunAt?: string;
}

export interface WorkflowHistoryItem {
  id: string;
  workflowName: string;
  result: string;
  ranAt: string;
}

export interface PersonalGoalItem {
  id: string;
  title: string;
  progress: number; // 0..100
  targetDate?: string;
}

export interface TutorProgressState {
  sessionsCompleted: number;
  quizzesCompleted: number;
  lastTopic: string;
  updatedAt: string;
}

export interface AdvancedLocalStoreData {
  plannerTasks: PlannerTaskItem[];
  memories: SmartMemoryItem[];
  memoryEnabled: boolean;
  knowledgeDocs: KnowledgeDocItem[];
  travelChecklist: TravelChecklistItem[];
  workflows: WorkflowRuleItem[];
  workflowHistory: WorkflowHistoryItem[];
  personalGoals: PersonalGoalItem[];
  tutorProgress: TutorProgressState;
  dashboardPrivate: boolean;
}

const STORAGE_KEY = "sajjat_ai_advanced_features_store_v1";

function defaultStore(): AdvancedLocalStoreData {
  return {
    plannerTasks: [],
    memories: [],
    memoryEnabled: true,
    knowledgeDocs: [],
    travelChecklist: [],
    workflows: [
      {
        id: "wf_morning_brief",
        name: "সকালের পরিকল্পনা রিমাইন্ডার",
        triggerLabel: "প্রতিদিন সকাল ৮:০০ (ম্যানুয়াল চেক)",
        actionSummary: "Smart Daily Planner খুলে দিনের অগ্রাধিকার কাজ দেখুন।",
        enabled: true,
        requiresConfirmation: true,
      },
    ],
    workflowHistory: [],
    personalGoals: [],
    tutorProgress: {
      sessionsCompleted: 0,
      quizzesCompleted: 0,
      lastTopic: "",
      updatedAt: "",
    },
    dashboardPrivate: false,
  };
}

export function loadAdvancedStore(): AdvancedLocalStoreData {
  if (typeof window === "undefined") return defaultStore();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultStore();
    const parsed = JSON.parse(raw);
    return {
      ...defaultStore(),
      ...parsed,
      plannerTasks: Array.isArray(parsed.plannerTasks) ? parsed.plannerTasks : [],
      memories: Array.isArray(parsed.memories) ? parsed.memories : [],
      knowledgeDocs: Array.isArray(parsed.knowledgeDocs) ? parsed.knowledgeDocs : [],
      travelChecklist: Array.isArray(parsed.travelChecklist) ? parsed.travelChecklist : [],
      workflows: Array.isArray(parsed.workflows) ? parsed.workflows : defaultStore().workflows,
      workflowHistory: Array.isArray(parsed.workflowHistory) ? parsed.workflowHistory : [],
      personalGoals: Array.isArray(parsed.personalGoals) ? parsed.personalGoals : [],
      tutorProgress: parsed.tutorProgress && typeof parsed.tutorProgress === "object"
        ? { ...defaultStore().tutorProgress, ...parsed.tutorProgress }
        : defaultStore().tutorProgress,
    };
  } catch {
    return defaultStore();
  }
}

export function saveAdvancedStore(data: AdvancedLocalStoreData): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function updateAdvancedStore(
  updater: (prev: AdvancedLocalStoreData) => AdvancedLocalStoreData
): AdvancedLocalStoreData {
  const next = updater(loadAdvancedStore());
  saveAdvancedStore(next);
  return next;
}

export function makeLocalId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function downloadTextFile(filename: string, content: string, mime = "text/plain;charset=utf-8"): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
