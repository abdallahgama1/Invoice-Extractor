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
    badge: 'Fastest • ~4s',
    badgeColor: 'bg-emerald-50 text-emerald-600 border-emerald-100',
    description: 'Recommended for daily use — fast (~3–5s/page) with automatic Grand Total verification',
    isDefault: true,
  },
  {
    id: 'gemini-4-helium',
    name: 'Gemini 4 Helium',
    badge: 'Deep • ~60s',
    badgeColor: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    description: 'Full-reasoning Gemini 4 multimodal model — slower (~45–65s/page) with deep verification',
  },
  {
    id: 'gemini-flash-latest',
    name: 'Gemini Flash (Latest)',
    badge: 'Thinking • ~40s',
    badgeColor: 'bg-amber-50 text-amber-600 border-amber-100',
    description: 'Google’s latest Flash model with full thinking enabled (~35–45s/page)',
  },
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    badge: 'Max Reasoning • ~65s',
    badgeColor: 'bg-purple-50 text-purple-600 border-purple-100',
    description: 'Heavy Gemini 4 reasoning model for complex/messy invoices (~60–70s/page)',
  },
  {
    id: 'gemma-4-26b-a4b-it',
    name: 'Gemma 4 26B Multimodal',
    badge: 'Gemma 4',
    badgeColor: 'bg-indigo-50 text-indigo-600 border-indigo-200',
    description: 'Google’s open multimodal Gemma 4 model on AI Studio',
  },
  {
    id: 'nvidia/nemotron-3.5-super-vl:free',
    name: 'OpenRouter (Nemotron 3.5 Vision)',
    badge: 'Free Vision',
    badgeColor: 'bg-teal-50 text-teal-700 border-teal-200',
    description: '100% free OpenRouter multimodal vision model (Images, PDFs & Sheets)',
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
      // Migrate legacy OpenRouter selections (including retired dots-3)
      if (trimmed.includes('/') || trimmed.startsWith('openrouter')) {
        localStorage.setItem(MODEL_STORAGE_KEY, 'nvidia/nemotron-3.5-super-vl:free');
        return 'nvidia/nemotron-3.5-super-vl:free';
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
