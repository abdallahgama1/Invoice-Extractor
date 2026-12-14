import React, { useRef } from 'react';
import { FilePlus, Upload, Sparkles, ArrowRight } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface NewInvoiceLandingProps {
  onCreateNew: () => void;
  onUpload: (files: File[]) => void;
}

export const NewInvoiceLanding: React.FC<NewInvoiceLandingProps> = ({
  onCreateNew,
  onUpload,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = React.useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => setIsDragging(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUpload(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onUpload(Array.from(e.target.files));
      e.target.value = '';
    }
  };

  return (
    <div className="flex items-center justify-center h-full w-full p-6">
      <div className="flex flex-col items-center gap-8 max-w-lg w-full">
        {/* Icon & Title */}
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="h-16 w-16 rounded-3xl bg-primary/10 text-primary flex items-center justify-center">
            <FilePlus className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-bold text-foreground tracking-tight">New Invoice</h2>
          <p className="text-sm text-muted-foreground max-w-sm">
            Create a blank invoice to fill manually, or upload a document for AI-powered extraction.
          </p>
        </div>

        {/* Two Options */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
          {/* Option 1: Create Blank */}
          <Card
            onClick={onCreateNew}
            className="group p-6 rounded-2xl border-border hover:border-primary/40 hover:bg-primary/5 cursor-pointer transition-all duration-200 flex flex-col items-center gap-4 text-center"
          >
            <div className="h-12 w-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center group-hover:bg-primary/20 transition-colors">
              <FilePlus className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground mb-1">Create Blank Invoice</h3>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Start with an empty form and fill in the details manually
              </p>
            </div>
            <Badge variant="outline" className="text-[10px] gap-1 font-medium text-primary border-primary/20">
              <ArrowRight className="h-3 w-3" />
              Start Editing
            </Badge>
          </Card>

          {/* Option 2: Upload Document */}
          <Card
            onClick={() => fileInputRef.current?.click()}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`group p-6 rounded-2xl cursor-pointer transition-all duration-200 flex flex-col items-center gap-4 text-center ${
              isDragging
                ? 'border-primary bg-primary/10 scale-[1.02]'
                : 'border-border hover:border-emerald-500/40 hover:bg-emerald-500/5'
            }`}
          >
            <div className={`h-12 w-12 rounded-2xl flex items-center justify-center transition-colors ${
              isDragging
                ? 'bg-primary/20 text-primary'
                : 'bg-emerald-500/10 text-emerald-600 group-hover:bg-emerald-500/20'
            }`}>
              <Upload className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground mb-1">Upload Document</h3>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Upload an invoice image, PDF, or Excel spreadsheet for AI extraction
              </p>
            </div>
            <Badge variant="outline" className="text-[10px] gap-1 font-medium text-emerald-600 border-emerald-500/20">
              <Sparkles className="h-3 w-3" />
              AI Extraction
            </Badge>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,application/pdf,.xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              onChange={handleFileSelect}
              className="hidden"
            />
          </Card>
        </div>

        {/* Hint */}
        <p className="text-[11px] text-muted-foreground/60 text-center">
          You can also drag & drop files onto the upload card above
        </p>
      </div>
    </div>
  );
};
