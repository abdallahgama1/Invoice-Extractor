import React, { useState, useRef, useEffect } from 'react';
import { Sparkles, ChevronDown, Check, Plus, Cpu, X } from 'lucide-react';
import {
  AI_MODELS,
  getSelectedAiModel,
  setSelectedAiModel,
  getModelDisplayName,
  AI_MODEL_CHANGED_EVENT,
} from '@/services/aiModelService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface AiModelSelectorProps {
  className?: string;
}

export const AiModelSelector: React.FC<AiModelSelectorProps> = ({ className = '' }) => {
  const [currentModel, setCurrentModel] = useState<string>(() => getSelectedAiModel());
  const [isOpen, setIsOpen] = useState(false);
  const [isCustomMode, setIsCustomMode] = useState(false);
  const [customInput, setCustomInput] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  // Sync with global event
  useEffect(() => {
    const handleUpdate = () => {
      setCurrentModel(getSelectedAiModel());
    };
    window.addEventListener(AI_MODEL_CHANGED_EVENT, handleUpdate);
    return () => window.removeEventListener(AI_MODEL_CHANGED_EVENT, handleUpdate);
  }, []);

  // Handle click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setIsCustomMode(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectModel = (modelId: string) => {
    setSelectedAiModel(modelId);
    setCurrentModel(modelId);
    setIsOpen(false);
    setIsCustomMode(false);
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customInput.trim();
    if (!trimmed) return;
    handleSelectModel(trimmed);
  };

  const currentDisplayName = getModelDisplayName(currentModel);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* Trigger Button */}
      <Button
        type="button"
        variant="outline"
        onClick={() => setIsOpen(!isOpen)}
        className={`h-9 px-3 rounded-xl border-border bg-background text-xs font-semibold flex items-center gap-2 transition-all shadow-xs ${
          isOpen ? 'ring-2 ring-ring/30 border-ring text-foreground' : 'text-foreground'
        }`}
        title="Select Google Gemini AI model for invoice OCR"
      >
        <div className="h-5 w-5 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
          <Sparkles className="h-3 w-3" />
        </div>

        <span className="font-bold text-foreground tracking-tight">
          {currentDisplayName}
        </span>

        <ChevronDown
          className={`w-3.5 h-3.5 text-muted-foreground transition-transform ${
            isOpen ? 'rotate-180 text-primary' : ''
          }`}
        />
      </Button>

      {/* Popover Dropdown */}
      {isOpen && (
        <div className="absolute right-0 top-full mt-2 w-80 bg-popover text-popover-foreground rounded-2xl border border-border shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-100 select-none">
          {/* Header */}
          <div className="p-3.5 border-b border-border bg-muted/40 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-primary" />
              <div>
                <h4 className="text-xs font-bold text-foreground">AI Extraction Engine</h4>
                <p className="text-[10px] text-muted-foreground">Select AI provider & model variant</p>
              </div>
            </div>
            <Badge variant="secondary" className="font-mono text-[10px]">
              {currentModel.includes('/') || currentModel.startsWith('openrouter')
                ? 'OpenRouter'
                : currentModel.startsWith('glm-')
                ? 'Z.AI'
                : 'Gemini'}
            </Badge>
          </div>

          {/* Model Options List */}
          <div className="p-2 space-y-1 max-h-72 overflow-y-auto">
            {AI_MODELS.map((model) => {
              const isSelected = currentModel === model.id;
              return (
                <div
                  key={model.id}
                  onClick={() => handleSelectModel(model.id)}
                  className={`p-2.5 rounded-xl cursor-pointer transition-all flex items-start justify-between gap-2.5 ${
                    isSelected
                      ? 'bg-accent text-accent-foreground font-semibold border border-border'
                      : 'hover:bg-accent/50 text-foreground border border-transparent'
                  }`}
                >
                  <div className="flex flex-col min-w-0 pr-1">
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-bold ${isSelected ? 'text-primary' : 'text-foreground'}`}>
                        {model.name}
                      </span>
                      {model.badge && (
                        <Badge variant="secondary" className="text-[9px] py-0 px-1.5 font-mono font-bold">
                          {model.badge}
                        </Badge>
                      )}
                    </div>
                    <span className="text-[11px] text-muted-foreground mt-0.5 leading-tight">
                      {model.description}
                    </span>
                  </div>

                  {isSelected && (
                    <Check className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  )}
                </div>
              );
            })}
          </div>

          {/* Custom Model Entry Footer */}
          <div className="p-2.5 border-t border-border bg-muted/20">
            {!isCustomMode ? (
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-muted-foreground font-medium">Need another version?</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setIsCustomMode(true);
                    setCustomInput('');
                  }}
                  className="h-6 text-[11px] font-semibold text-primary hover:text-primary p-1 gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Custom Model</span>
                </Button>
              </div>
            ) : (
              <form onSubmit={handleCustomSubmit} className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-semibold text-foreground">
                  <span>Enter Model ID:</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setIsCustomMode(false)}
                    className="h-5 w-5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-3 h-3" />
                  </Button>
                </div>
                <Input
                  type="text"
                  value={customInput}
                  onChange={(e) => setCustomInput(e.target.value)}
                  placeholder="e.g. gemini-3.7-flash-high"
                  className="h-8 text-xs font-mono"
                  autoFocus
                />
                <div className="flex justify-end gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsCustomMode(false)}
                    className="h-7 text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    className="h-7 text-xs font-semibold"
                  >
                    Use Model
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
