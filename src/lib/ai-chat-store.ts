"use client";

import { create } from "zustand";
import { isFreeAiModelId, type AiNoteEdit } from "./ai-note-edits";

type ModelPricing = {
  prompt?: string;
  completion?: string;
  image?: string;
  request?: string;
};

export type AiChatModel = {
  id: string;
  name: string;
  description?: string | null;
  contextLength?: number | null;
  pricing?: ModelPricing | null;
};

export type AiChatModelStatus =
  | "idle"
  | "loading"
  | "ready"
  | "missing_key"
  | "auth_failed"
  | "error";

export type AiChatSendStatus = "idle" | "sending" | "error";

export type AiChatMessageRole = "user" | "assistant" | "error";

export type AiChatMessage = {
  id: string;
  role: AiChatMessageRole;
  content: string;
  createdAt: number;
  status?: "loading" | "complete";
  details?: string;
  reveal?: boolean;
  workspaceId?: string;
  edit?: AiNoteEdit;
  editTarget?: Omit<AiNoteEdit, "changes" | "state">;
};

export type AiChatError = {
  title: string;
  message: string;
  details?: string;
};

type ModelListResponse =
  | {
      ok: true;
      status: "ready";
      models: AiChatModel[];
    }
  | {
      ok: false;
      status: "missing_key" | "auth_failed" | "provider_error" | "invalid_request";
      error: { code: string; message: string; details?: unknown };
    };

type AiChatState = {
  panelOpen: boolean;
  drafts: Record<string, string>;
  models: AiChatModel[];
  modelStatus: AiChatModelStatus;
  modelError: AiChatError | null;
  selectedModelId: string | null;
  freeModelsOnly: boolean;
  setFreeModelsOnly: (value: boolean) => void;
  sendStatus: AiChatSendStatus;
  sendError: AiChatError | null;
  messages: AiChatMessage[];
  attachedNoteIds: string[];
  setPanelOpen: (open: boolean) => void;
  setDraft: (workspaceId: string, draft: string) => void;
  togglePanel: () => void;
  setSelectedModelId: (modelId: string | null) => void;
  setSendStatus: (status: AiChatSendStatus, error?: AiChatError | null) => void;
  addMessage: (message: AiChatMessage) => void;
  updateMessage: (id: string, update: Partial<AiChatMessage>) => void;
  removeMessage: (id: string) => void;
  clearMessages: () => void;
  attachNote: (noteId: string) => void;
  detachNote: (noteId: string) => void;
  clearAttachments: () => void;
  ensureStatus: () => Promise<void> | void;
  ensureModels: () => Promise<void> | void;
};

const MODEL_ENDPOINT = "/api/ai/openrouter";
const STATUS_ENDPOINT = `${MODEL_ENDPOINT}?status=1`;
let inflightModels: Promise<void> | null = null;
let inflightStatus: Promise<void> | null = null;
let restoredModelPreference = false;
const FREE_MODEL_PREFERENCE = "markup.ai.free-models-only";

function selectModel(models: AiChatModel[], selected: string | null, freeOnly: boolean) {
  const available = freeOnly ? models.filter((model) => isFreeAiModelId(model.id)) : models;
  return available.find((model) => model.id === selected)?.id
    ?? available.find((model) => model.id === "openrouter/free")?.id
    ?? available.find((model) => isFreeAiModelId(model.id))?.id
    ?? (freeOnly ? null : available[0]?.id ?? null);
}

function formatDetails(details?: unknown): string | undefined {
  if (!details) return undefined;
  if (typeof details === "string") {
    return details.length > 800 ? `${details.slice(0, 800)}...` : details;
  }
  try {
    const serialized = JSON.stringify(details);
    return serialized.length > 800 ? `${serialized.slice(0, 800)}...` : serialized;
  } catch {
    return undefined;
  }
}

function buildModelError(data: ModelListResponse | null): { status: AiChatModelStatus; error: AiChatError } {
  const fallback: AiChatError = {
    title: "Unable to load models",
    message: "We could not fetch the OpenRouter model list. Please try again.",
  };

  if (!data || data.ok) {
    return { status: "error", error: fallback };
  }

  switch (data.status) {
    case "missing_key":
      return {
        status: "missing_key",
        error: {
          title: "OpenRouter not configured",
          message: "Set OPENROUTER_API_KEY to enable Markup AI.",
        },
      };
    case "auth_failed":
      return {
        status: "auth_failed",
        error: {
          title: "OpenRouter authentication failed",
          message: "Check your OPENROUTER_API_KEY and try again.",
          details: formatDetails(data.error?.details) ?? formatDetails(data.error?.message),
        },
      };
    case "provider_error":
      return {
        status: "error",
        error: {
          title: "OpenRouter error",
          message: data.error?.message || fallback.message,
          details: formatDetails(data.error?.details),
        },
      };
    default:
      return {
        status: "error",
        error: {
          title: "OpenRouter error",
          message: data.error?.message || fallback.message,
          details: formatDetails(data.error?.details),
        },
      };
  }
}

export const useAiChatStore = create<AiChatState>((set, get) => ({
  panelOpen: false,
  drafts: {},
  models: [],
  modelStatus: "idle",
  modelError: null,
  selectedModelId: null,
  freeModelsOnly: true,
  sendStatus: "idle",
  sendError: null,
  messages: [],
  attachedNoteIds: [],
  setDraft: (workspaceId, draft) => set((state) => ({ drafts: { ...state.drafts, [workspaceId]: draft } })),

  setPanelOpen: (open) => {
    set({ panelOpen: open });
    if (open) {
      void get().ensureModels();
    }
  },

  togglePanel: () => {
    const nextOpen = !get().panelOpen;
    set({ panelOpen: nextOpen });
    if (nextOpen) {
      void get().ensureModels();
    }
  },

  setSelectedModelId: (modelId) => set((state) => ({
    selectedModelId: selectModel(state.models, modelId, state.freeModelsOnly),
  })),
  setFreeModelsOnly: (freeModelsOnly) => {
    set((state) => ({
      freeModelsOnly,
      selectedModelId: selectModel(state.models, state.selectedModelId, freeModelsOnly),
    }));
    try { window.localStorage.setItem(FREE_MODEL_PREFERENCE, String(freeModelsOnly)); } catch {}
  },

  setSendStatus: (status, error = null) => set({ sendStatus: status, sendError: error }),

  addMessage: (message) => set((state) => ({ messages: [...state.messages, message] })),

  updateMessage: (id, update) =>
    set((state) => ({
      messages: state.messages.map((message) =>
        message.id === id ? { ...message, ...update } : message
      ),
    })),

  removeMessage: (id) =>
    set((state) => ({ messages: state.messages.filter((message) => message.id !== id) })),

  clearMessages: () => set({ messages: [] }),

  attachNote: (noteId) => set((state) => {
    if (state.attachedNoteIds.includes(noteId)) return state;
    return { attachedNoteIds: [...state.attachedNoteIds, noteId] };
  }),

  detachNote: (noteId) => set((state) => ({
    attachedNoteIds: state.attachedNoteIds.filter((id) => id !== noteId),
  })),

  clearAttachments: () => set({ attachedNoteIds: [] }),

  ensureStatus: async () => {
    const { modelStatus, models } = get();
    if (modelStatus === "loading") return;
    if (modelStatus === "ready" && models.length > 0) return;
    if (modelStatus === "missing_key" || modelStatus === "auth_failed") return;
    if (inflightStatus) return inflightStatus;

    inflightStatus = (async () => {
      try {
        const res = await fetch(STATUS_ENDPOINT, {signal: AbortSignal.timeout(15000)});
        const data = (await res.json().catch(() => null)) as ModelListResponse | null;

        if (!data || !data.ok) {
          const { status, error } = buildModelError(data);
          set({ modelStatus: status, modelError: error, models: [] });
          return;
        }

        set((state) => ({
          modelStatus: state.modelStatus === "ready" ? state.modelStatus : "ready",
          modelError: null,
        }));
      } catch (error) {
        set({
          modelStatus: "error",
          modelError: {
            title: "Unable to reach OpenRouter",
            message: "We could not check the AI status. Please try again.",
            details: error instanceof Error ? error.message : undefined,
          },
        });
      } finally {
        inflightStatus = null;
      }
    })();

    return inflightStatus;
  },

  ensureModels: async () => {
    if (!restoredModelPreference && typeof window !== "undefined") {
      restoredModelPreference = true;
      try {
        if (window.localStorage.getItem(FREE_MODEL_PREFERENCE) === "false") set({ freeModelsOnly: false });
      } catch {}
    }
    const { modelStatus, models } = get();
    if (modelStatus === "loading") return;
    if (modelStatus === "ready" && models.length > 0) return;
    if (inflightModels) return inflightModels;

    set({ modelStatus: "loading", modelError: null });

    inflightModels = (async () => {
      try {
        const res = await fetch(MODEL_ENDPOINT, {signal: AbortSignal.timeout(15000)});
        const data = (await res.json().catch(() => null)) as ModelListResponse | null;

        if (!data || !data.ok) {
          const { status, error } = buildModelError(data);
          set({ modelStatus: status, modelError: error, models: [] });
          return;
        }

        const nextModels = Array.isArray(data.models) ? data.models : [];
        set((state) => ({
          models: nextModels,
          modelStatus: "ready",
          modelError: null,
          selectedModelId: selectModel(nextModels, state.selectedModelId, state.freeModelsOnly),
        }));
      } catch (error) {
        set({
          modelStatus: "error",
          modelError: {
            title: "Unable to load models",
            message: "We could not reach OpenRouter. Please try again.",
            details: error instanceof Error ? error.message : undefined,
          },
        });
      } finally {
        inflightModels = null;
      }
    })();

    return inflightModels;
  },
}));
