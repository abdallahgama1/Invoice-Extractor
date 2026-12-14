import React from 'react';
import { Loader2, Sparkles, BrainCircuit, X } from 'lucide-react';
import { getSelectedAiModel, getModelDisplayName } from '@/services/aiModelService';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

interface LoadingOverlayProps {
  message?: string;
  onCancel?: () => void;
}

export const LoadingOverlay: React.FC<LoadingOverlayProps> = ({ 
  message = 'AI is analyzing invoice document...',
  onCancel
}) => {
  const activeModelName = getModelDisplayName(getSelectedAiModel());

  return (
    <div className="fixed bottom-6 right-6 z-50 pointer-events-auto animate-in slide-in-from-bottom-5 duration-200">
      <Card className="flex items-center gap-3.5 bg-card/95 backdrop-blur-sm border-border p-4 rounded-2xl shadow-2xl max-w-md relative overflow-hidden">
        <div className="relative shrink-0">
          <div className="h-10 w-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
            <BrainCircuit className="h-5 w-5 animate-pulse text-primary" />
          </div>
          <Loader2 className="h-12 w-12 animate-spin text-primary/30 absolute -top-1 -left-1" />
        </div>

        <div className="flex-1 min-w-0 pr-1">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            <h3 className="text-xs font-bold text-foreground tracking-tight truncate">
              Extracting with {activeModelName}
            </h3>
          </div>
          
          <p className="text-[11px] text-muted-foreground leading-snug mt-0.5 truncate" title={message}>
            {message}
          </p>

          <div className="mt-2 w-full bg-muted rounded-full h-1 overflow-hidden">
            <div className="bg-primary h-full w-2/3 rounded-full animate-[pulse_1.5s_ease-in-out_infinite]" />
          </div>
        </div>

        {onCancel && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onCancel}
            className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground shrink-0"
            title="Dismiss / Cancel"
          >
            <X className="w-4 h-4" />
          </Button>
        )}
      </Card>
    </div>
  );
};
