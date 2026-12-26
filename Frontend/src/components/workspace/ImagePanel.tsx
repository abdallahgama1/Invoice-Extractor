import React, { useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCw,
  RefreshCw,
  UploadCloud,
  FileImage,
  FileText,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  ExternalLink,
  X,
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
  compact?: boolean;
  onExpandModal?: () => void;
  onCloseSplit?: () => void;
}

export const ImagePanel: React.FC<ImagePanelProps> = React.memo(({
  sourceImageUrl,
  sourceImageUrls = [],
  activeImageIndex = 0,
  onSelectImageIndex,
  uiStatus,
  onFileSelect,
  compact = false,
  onExpandModal,
  onCloseSplit,
}) => {
  const [zoom, setZoom] = useState<number>(100);
  const [rotation, setRotation] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // Normalize source file list
  const images = sourceImageUrls.length > 0
    ? sourceImageUrls
    : (sourceImageUrl ? [sourceImageUrl] : []);

  const currentIndex = Math.min(Math.max(0, activeImageIndex), Math.max(0, images.length - 1));
  const activeImage = images[currentIndex] || null;
  const cleanPath = activeImage ? activeImage.toLowerCase().split('?')[0] : '';
  const isPdf = cleanPath.endsWith('.pdf');
  const isSpreadsheet = cleanPath.endsWith('.xlsx') || cleanPath.endsWith('.xls') || cleanPath.endsWith('.csv');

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

  const handleWheel = (e: React.WheelEvent) => {
    if (!e.ctrlKey || isPdf || isSpreadsheet || !activeImage) return;
    e.preventDefault();
    setZoom(prev => {
      const delta = e.deltaY < 0 ? 15 : -15;
      return Math.min(300, Math.max(50, prev + delta));
    });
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
    <Card className="flex flex-col h-full w-full bg-card rounded-2xl border-border/80 shadow-xs overflow-hidden relative">
      {/* Top Toolbar */}
      <div className={`${compact ? 'h-11 px-3' : 'h-13 px-5'} border-b border-border/70 bg-card flex items-center justify-between gap-2 shrink-0`}>
        <div className="flex items-center gap-2 shrink-0">
          <div className={`${compact ? 'h-6 w-6' : 'h-7 w-7'} rounded-lg bg-primary/12 text-primary flex items-center justify-center shrink-0`} title="Source Document">
            {isPdf ? <FileText className="h-3.5 w-3.5" /> : <FileImage className="h-3.5 w-3.5" />}
          </div>
          {!compact && (
            <>
              <span className="text-sm font-bold text-foreground tracking-tight">
                Source
              </span>
              {images.length > 0 && (
                <Badge variant="secondary" className="text-[10px] font-mono py-0">
                  {images.length > 1 ? `${images.length}p` : (isPdf ? 'PDF' : '1p')}
                </Badge>
              )}
            </>
          )}
        </div>

        {/* Center: Multi-page Pagination Controls */}
        {images.length > 1 && (
          <div className="flex items-center gap-0.5 bg-muted/50 px-1.5 py-0.5 rounded-lg border border-border/80 shrink-0">
            <Button
              variant="ghost"
              size="icon"
              onClick={handlePrevPage}
              disabled={currentIndex === 0}
              className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground disabled:opacity-30 rounded-md"
              title="Previous Page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>

            <span className="text-[11px] font-semibold text-foreground px-1.5 select-none min-w-[44px] text-center font-mono">
              {currentIndex + 1}/{images.length}
            </span>

            <Button
              variant="ghost"
              size="icon"
              onClick={handleNextPage}
              disabled={currentIndex === images.length - 1}
              className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground disabled:opacity-30 rounded-md"
              title="Next Page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}

        {/* Right Controls: Zoom/Rotate (for images) or Open External (for PDFs) + Modal/Close */}
        <div className="flex items-center gap-1 shrink-0">
          {!isPdf && !isSpreadsheet && (
            <div className="flex items-center gap-0.5 bg-muted/50 p-0.5 rounded-lg border border-border/80">
              <Button
                variant="ghost"
                size="icon"
                onClick={handleZoomOut}
                disabled={!activeImage}
                className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground rounded-md"
                title="Zoom Out (or Ctrl + Wheel)"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </Button>

              <span className="text-[11px] font-semibold text-muted-foreground px-1 select-none min-w-[36px] text-center font-mono">
                {zoom}%
              </span>

              <Button
                variant="ghost"
                size="icon"
                onClick={handleZoomIn}
                disabled={!activeImage}
                className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground rounded-md"
                title="Zoom In (or Ctrl + Wheel)"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </Button>

              <Separator orientation="vertical" className="h-3.5 mx-0.5" />

              <Button
                variant="ghost"
                size="icon"
                onClick={handleRotate}
                disabled={!activeImage}
                className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground rounded-md"
                title="Rotate 90°"
              >
                <RotateCw className="h-3.5 w-3.5" />
              </Button>

              <Button
                variant="ghost"
                size="icon"
                onClick={handleReset}
                disabled={!activeImage}
                className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground rounded-md"
                title="Reset View"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}

          {isPdf && activeImage && (
            <a
              href={activeImage}
              target="_blank"
              rel="noreferrer"
              title="Open PDF in new tab"
              className="inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {!compact && <span>Open</span>}
            </a>
          )}

          {onExpandModal && activeImage && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onExpandModal}
              className="h-7 w-7 text-muted-foreground hover:text-foreground rounded-lg"
              title="Open fullscreen modal"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </Button>
          )}

          {onCloseSplit && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onCloseSplit}
              className="h-7 w-7 text-muted-foreground hover:text-foreground rounded-lg"
              title="Close Split View"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* Main Canvas / Viewer Area */}
      <div
        onWheel={handleWheel}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`flex-1 bg-muted/25 relative overflow-auto flex items-center justify-center ${
          isPdf ? 'p-2' : (compact ? 'p-3' : 'p-6')
        } ${isDragging ? 'ring-2 ring-primary bg-primary/5' : ''}`}
      >
        {activeImage ? (
          isPdf ? (
            <iframe
              src={activeImage}
              title={`Source PDF Page ${currentIndex + 1}`}
              className="w-full h-full min-h-[320px] border border-border rounded-xl bg-white"
            />
          ) : isSpreadsheet ? (
            <div className="flex flex-col items-center justify-center text-center p-6 max-w-xs gap-2.5">
              <div className="h-12 w-12 rounded-2xl bg-emerald-500/12 text-emerald-500 flex items-center justify-center">
                <FileText className="h-6 w-6" />
              </div>
              <p className="text-xs font-semibold text-foreground">Spreadsheet Source File</p>
              <p className="text-[11px] text-muted-foreground">
                Excel/CSV files cannot be rendered as images. Download or open it directly to inspect raw columns.
              </p>
              <a
                href={activeImage}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Source File
              </a>
            </div>
          ) : (
            <div className="flex items-center justify-center min-h-full min-w-full relative">
              <img
                src={activeImage}
                alt={`Invoice Page ${currentIndex + 1}`}
                style={{
                  transform: `scale(${zoom / 100}) rotate(${rotation}deg)`,
                  transformOrigin: 'center center',
                  transition: 'transform 0.12s ease-out',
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
                    className="absolute left-2 top-1/2 -translate-y-1/2 z-20 h-8 w-8 rounded-full bg-card/90 border-border text-foreground shadow-md disabled:opacity-20"
                    title="Previous Page"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>

                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handleNextPage}
                    disabled={currentIndex === images.length - 1}
                    className="absolute right-2 top-1/2 -translate-y-1/2 z-20 h-8 w-8 rounded-full bg-card/90 border-border text-foreground shadow-md disabled:opacity-20"
                    title="Next Page"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </>
              )}
            </div>
          )
        ) : (
          /* Empty Upload Dropzone */
          <div className="flex flex-col items-center justify-center text-center p-8 max-w-sm">
            <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center text-primary mb-4">
              <UploadCloud className="h-7 w-7" />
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
});
ImagePanel.displayName = 'ImagePanel';
