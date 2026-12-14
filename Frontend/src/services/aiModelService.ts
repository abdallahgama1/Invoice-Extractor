export interface AiModelOption {
  id: string;
  name: string;
  badge?: string;
  badgeColor?: string;
  description: string;
  isDefault?: boolean;
}

export const AI_MODELS: AiModelOption[] = [
  {
    id: 'gemini-flash-lite-latest',
    name: 'Gemini Flash-Lite (Latest)',
    badge: 'Recommended',
    badgeColor: 'bg-emerald-50 text-emerald-600 border-emerald-100',
    description: 'Always points to Google’s newest Flash-Lite model with active quota',
    isDefault: true,
  },
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash-Lite',
    badge: 'Fast & Stable',
    badgeColor: 'bg-blue-50 text-[#1d94fc] border-blue-100',
    description: 'Proven high-speed Google OCR model with active free tier',
  },
  {
    id: 'gemini-flash-latest',
    name: 'Gemini Flash (Latest)',
    badge: 'Auto-Latest',
    badgeColor: 'bg-amber-50 text-amber-600 border-amber-100',
    description: 'Always points to Google’s newest flagship Flash model',
  },
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    badge: 'Gen-4',
    badgeColor: 'bg-purple-50 text-purple-600 border-purple-100',
    description: 'Google’s next-generation Gemini 4 multimodal reasoning model',
  },
  {
    id: 'dots-studio/dots-3-note-preview:free',
    name: 'OpenRouter (Dots-3 Note Vision)',
    badge: 'Free Vision',
    badgeColor: 'bg-teal-50 text-teal-700 border-teal-200',
    description: '100% free multimodal OCR vision model (Images, PDFs & Sheets)',
  },
  {
    id: 'glm-5.3-flash',
    name: 'Z.AI (GLM-5.3 Flash)',
    badge: 'Z.AI Vision',
    badgeColor: 'bg-rose-50 text-rose-600 border-rose-100',
    description: 'Multimodal vision model from Z.AI (Images, PDFs & Sheets)',
  }
];

const MODEL_STORAGE_KEY = 'invoice_extractor_selected_gemini_model_v4';
export const AI_MODEL_CHANGED_EVENT = 'invoice_extractor_ai_model_changed';

export const getSelectedAiModel = (): string => {
  try {
    const saved = localStorage.getItem(MODEL_STORAGE_KEY);
    if (saved && saved.trim()) {
      const trimmed = saved.trim();
      const validIds = AI_MODELS.map(m => m.id);
      if (validIds.includes(trimmed)) {
        return trimmed;
      }
      // Migrate legacy Z.AI selections
      if (trimmed.startsWith('glm-')) {
        localStorage.setItem(MODEL_STORAGE_KEY, 'glm-5.3-flash');
        return 'glm-5.3-flash';
      }
      // Migrate legacy OpenRouter selections
      if (trimmed.includes('/') || trimmed.startsWith('openrouter')) {
        localStorage.setItem(MODEL_STORAGE_KEY, 'dots-studio/dots-3-note-preview:free');
        return 'dots-studio/dots-3-note-preview:free';
      }
      // Migrate legacy Google Gemini selections
      if (trimmed.startsWith('gemini-')) {
        localStorage.setItem(MODEL_STORAGE_KEY, 'gemini-flash-lite-latest');
        return 'gemini-flash-lite-latest';
      }
      return trimmed;
    }
  } catch (e) {
    console.error('Failed to read selected AI model from localStorage:', e);
  }
  return 'gemini-flash-lite-latest';
};

export const setSelectedAiModel = (modelId: string): void => {
  try {
    localStorage.setItem(MODEL_STORAGE_KEY, modelId);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(AI_MODEL_CHANGED_EVENT, { detail: modelId }));
    }
  } catch (e) {
    console.error('Failed to save selected AI model to localStorage:', e);
  }
};

export const getModelDisplayName = (modelId: string): string => {
  const found = AI_MODELS.find(m => m.id === modelId);
  if (found) return found.name;
  return modelId; // Custom user model ID
};
