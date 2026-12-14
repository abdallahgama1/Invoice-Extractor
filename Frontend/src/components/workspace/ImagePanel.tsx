import React, { useState } from 'react';
import { 
  ZoomIn, 
  ZoomOut, 
  RotateCw, 
  RefreshCw, 
  UploadCloud, 
  FileImage, 
  ChevronLeft, 
  ChevronRight, 
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';

interface ImagePanelProps {
  sourceImageUrl: string | null;
  sourceImageUrls?: string[];
  activeImageIndex?: number;
  onSelectImageIndex?: (index: number) => void;
  uiStatus: string;
  onFileSelect?: (files: File | File[]) => void;
}

export const ImagePanel: React.FC<ImagePanelProps> = ({ 
  sourceImageUrl, 
  sourceImageUrls = [], 
  activeImageIndex = 0,
  onSelectImageIndex,
  uiStatus, 
  onFileSelect 
}) => {
  const [zoom, setZoom] = useState<number>(100);
  const [rotation, setRotation] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // Normalize image list
  const images = sourceImageUrls.length > 0 
    ? sourceImageUrls 
    : (sourceImageUrl ? [sourceImageUrl] : []);
    
  const currentIndex = Math.min(Math.max(0, activeImageIndex), Math.max(0, images.length - 1));
  const activeImage = images[currentIndex] || null;

  const handleZoomIn = () => setZoom(prev => Math.min(prev + 25, 300));
  const handleZoomOut = () => setZoom(prev => Math.max(prev - 25, 50));
  const handleReset = () => {
    setZoom(100);
    setRotation(0);
  };
  const handleRotate = () => setRotation(prev => (prev + 90) % 360);

  const handlePrevPage = () => {
    if (currentIndex > 0 && onSelectImageIndex) {
      onSelectImageIndex(currentIndex - 1);
    }
  };

  const handleNextPage = () => {
    if (currentIndex < images.length - 1 && onSelectImageIndex) {
      onSelectImageIndex(currentIndex + 1);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0 && onFileSelect) {
      const filesArray = Array.from(e.dataTransfer.files);
      onFileSelect(filesArray);
    }
  };

  return (
    <Card className="flex flex-col h-full w-full bg-card rounded-2xl border-border shadow-sm overflow-hidden relative transition-all">
      {/* Top Toolbar */}
      <div className="h-14 border-b border-border bg-card flex items-center justify-between px-5 shrink-0">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
            <FileImage className="h-4 w-4" />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-foreground tracking-tight">Source Document</span>
            {images.length > 0 && (
              <Badge variant="success" className="text-[10px] font-bold uppercase py-0.5">
                {images.length > 1 ? `${images.length} Pages` : 'Loaded'}
              </Badge>
            )}
          </div>
        </div>

        {/* Center: Multi-page Pagination Controls */}
        {images.length > 1 && (
          <div className="flex items-center gap-1 bg-muted/50 px-2 py-1 rounded-xl border border-border">
            <Button
              variant="ghost"
              size="icon"
              onClick={handlePrevPage}
              disabled={currentIndex === 0}
              className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground disabled:opacity-30 rounded-lg"
              title="Previous Page"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>

            <span className="text-xs font-semibold text-primary px-2 select-none min-w-[70px] text-center font-mono">
              {currentIndex + 1} / {images.length}
            </span>

            <Button
              variant="ghost"
              size="icon"
              onClick={handleNextPage}
              disabled={currentIndex === images.length - 1}
              className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground disabled:opacity-30 rounded-lg"
              title="Next Page"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        )}

        {/* Zoom & Rotation Controls */}
        <div className="flex items-center gap-1 bg-muted/50 p-1 rounded-xl border border-border">
          <Button
            variant="ghost"
            size="icon"
            onClick={handleZoomOut}
            disabled={!activeImage}
            className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground rounded-lg"
            title="Zoom Out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>

          <span className="text-xs font-semibold text-muted-foreground px-1.5 select-none min-w-[42px] text-center font-mono">
            {zoom}%
          </span>

          <Button
            variant="ghost"
            size="icon"
            onClick={handleZoomIn}
            disabled={!activeImage}
            className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground rounded-lg"
            title="Zoom In"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>

          <Separator orientation="vertical" className="h-3.5 mx-0.5" />

          <Button
            variant="ghost"
            size="icon"
            onClick={handleRotate}
            disabled={!activeImage}
            className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground rounded-lg"
            title="Rotate 90°"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={handleReset}
            disabled={!activeImage}
            className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground rounded-lg"
            title="Reset View"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Main Canvas / Viewer Area */}
      <div 
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`flex-1 bg-muted/30 relative overflow-auto flex items-center justify-center p-6 transition-all ${
          isDragging ? 'ring-2 ring-primary bg-primary/5' : ''
        }`}
      >
        {activeImage ? (
          <div className="flex items-center justify-center min-h-full min-w-full relative">
            <img
              src={activeImage}
              alt={`Invoice Page ${currentIndex + 1}`}
              style={{
                transform: `scale(${zoom / 100}) rotate(${rotation}deg)`,
                transformOrigin: 'center center',
                transition: 'transform 0.15s ease-out',
              }}
              className={`max-w-full max-h-full object-contain rounded-xl shadow-md border border-border select-none ${
                uiStatus === 'extracting' ? 'opacity-40 blur-xs' : 'opacity-100'
              }`}
            />

            {/* Quick Floating Page Arrows */}
            {images.length > 1 && (
              <>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={handlePrevPage}
                  disabled={currentIndex === 0}
                  className="absolute left-3 top-1/2 -translate-y-1/2 z-20 h-9 w-9 rounded-full bg-card/90 backdrop-blur-xs border-border text-foreground shadow-md disabled:opacity-20 hover:scale-105"
                  title="Previous Page"
                >
                  <ChevronLeft className="h-5 w-5" />
                </Button>

                <Button
                  variant="outline"
                  size="icon"
                  onClick={handleNextPage}
                  disabled={currentIndex === images.length - 1}
                  className="absolute right-3 top-1/2 -translate-y-1/2 z-20 h-9 w-9 rounded-full bg-card/90 backdrop-blur-xs border-border text-foreground shadow-md disabled:opacity-20 hover:scale-105"
                  title="Next Page"
                >
                  <ChevronRight className="h-5 w-5" />
                </Button>
              </>
            )}
          </div>
        ) : (
          /* Empty Upload Dropzone */
          <div className="flex flex-col items-center justify-center text-center p-8 max-w-sm">
            <div className="h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center text-primary mb-4">
              <UploadCloud className="h-8 w-8" />
            </div>
            <h4 className="text-sm font-bold text-foreground mb-1">
              Upload Invoice or Receipt
            </h4>
            <p className="text-xs text-muted-foreground mb-5 leading-relaxed">
              Drag and drop multi-page invoice images or PDF files here, or click upload document in the header.
            </p>
            <label className="cursor-pointer">
              <input 
                type="file" 
                multiple
                accept="image/*,application/pdf"
                className="hidden" 
                onChange={(e) => {
                  if (e.target.files && onFileSelect) {
                    onFileSelect(Array.from(e.target.files));
                  }
                }}
              />
              <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-all shadow-sm">
                <UploadCloud className="h-4 w-4" />
                Browse Files
              </span>
            </label>
          </div>
        )}
      </div>
    </Card>
  );
};
