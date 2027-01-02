# Invoice Extractor

A full-stack, Obsidian-Black & Soft-Paper ERP invoice workspace for high-accuracy, high-speed invoice data extraction using multimodal AI (**Google Gemini / Gemma 4**, **OpenRouter**, and **Z.AI**), featuring deterministic digital-PDF and spreadsheet parsing, parallel camera-photo processing, in-memory fuzzy Master Catalog validation, SKU price history & supplier price-hike reports, bulk `.zip` ERP exports, and automatic daily SQLite backups.

---

## Key Features

### Smart Multi-Format Extraction Pipeline
- **Deterministic Spreadsheets (`.xlsx`, `.xls`, `.csv`):** AI inspects only a compact preview to map column indices (including optional `fallbackBarcodeCol` and custom prompt notes), then Node parses every row deterministically with SheetJS (`raw: true` — zero dropped rows and zero scientific notation on 13-digit EAN barcodes).
- **Deterministic X-Column Digital PDFs & Parallel Vision PDFs:** Projects `pdfjs-dist` `(x, y, width)` coordinates onto an aligned column grid across all pages—parsing multi-page bills deterministically in `~2–3 s` with automatic fallback to batched digital-text AI on complex layouts and `pdf-lib` 4-page parallel Vision chunking on scanned PDFs.
- **Parallel Camera Photo Pre-Processing (`sharp`) & 2-Page Batching:** Automatically fixes EXIF orientation, normalizes low-light contrast, sharpens small digits, and encodes high-detail Q90 `4:4:4` images in parallel (`<= 2200px`, zero cropping, `MEDIA_RESOLUTION_HIGH`), batching multi-page photos into parallel 2-page Vision calls while archiving original untouched uploads in `Backend/storage/`.
- **VAT-Aware Grand Total Audit & Auto-Escalation Self-Check:** Captures both the final payable `invoiceGrandTotal` and pre-VAT `invoiceSubtotal`, automatically matches whichever basis aligns with the invoice's line items (handling both ex-VAT and VAT-inclusive Egyptian bills cleanly), and optionally triggers 1 monotonic escalation pass (`Gemini Flash-Lite` → `Gemini 4 Helium`) on true mismatches.

### Pro Workspace & Eye-Comfort UI
- **Obsidian Black & Soft Paper Themes:** True OLED `#080808` dark mode and soft light mode, crisp tabular **Inter** numerals with clean open zeros, smart uniform decimal alignment per invoice, custom date picker, and context-aware `56px` top search (`Ctrl+K`).
- **Side-by-Side Resizable Split View:** Inspect multi-page invoice photos or embedded `.pdf` files right beside the live virtualized line-items grid, with a draggable divider, `Ctrl + Wheel` zoom, rotation, and fullscreen lightbox pop-out.
- **Fast Keyboard & Safety Ergonomics:** Excel-style `Enter` / `↓` / `↑` vertical cell navigation, 30-step grid **Undo / Redo** (`Ctrl+Z` / `Ctrl+Y`), collapsible responsive metadata bar, and **`Prev / Next` Invoice Queue Navigation** (`Alt+←` / `Alt+→`) with automatic pending-save flush.

### Master Catalog Intelligence, Quick-Add Protection & SKU Price History
- **In-Memory 46k+ Product Index (`masterSearchService.js`):** Sub-millisecond exact, leading-zero, hyphen-stripped, and RTL local accessory (`8-BR-6` / `7-BT-1`) lookup, plus fuzzy `Fix?` suggestions (`1-digit typo`, `2-digit typo`, `Name match`) and full catalog search.
- **1-Click `+ Add to Master` (Protected Across Re-uploads):** Register brand-new SKUs directly from any red **`Missing`** row into SQLite and the live index (`< 1 ms`). Manually quick-added SKUs (`is_manual = 1`) are **automatically preserved** when uploading fresh ERP Master Excel files until the ERP sheet includes them, and can be exported in your exact 7-column ERP Master Sheet format from **Default Values**.
- **Learned Supplier Barcode Aliases:** Every barcode correction via **`Fix?`** or **Search** is remembered per supplier in SQLite (`barcode_aliases`, with 1-click Undo) and auto-applied on future invoices.
- **Inline SKU Price History Popover:** Click any price variance badge (`▲ +X%` / `▼ -X%`) or hover clock icon on a row's price to inspect the last 6 historical invoices (`Current` vs `Master Cost` vs `Last Paid`, `Min/Avg/Max`, and click-to-open links).

### Dashboard, Bulk ERP Export, Reports & Automatic Daily Backups
- **Rich Dashboard Directory:** Compact clickable period KPI cards (`Purchases`, `Sales`, `Pending Export`), status filter chips (`Needs Export`, `Unassigned`, `Exported`), date-range filter, live `Items` & `Total` columns, clickable rows, and **Bulk `.zip` Export** packaging native 3-sheet ERP `.xlsx` workbooks (`OrderBills` + `OrderDetails` + `extracted invoice` / `SalesBills` + `SalesDetails` + `extracted invoice`).
- **Reports & Price-Hike Insights Tab:** Fast `< 25 ms` analytics across your full archive — monthly Purchases vs Sales interactive SVG chart, **Supplier Price-Hike Alerts** ranked by financial impact (`qty × unit increase`), Top Suppliers & Branches rankings, and 1-click 4-sheet Management `.xlsx` export.
- **Automatic Daily Online SQLite Backups:** Crash-safe online `db.backup()` snapshots run automatically once per day into `Backend/backups/` (keeping the last 14 snapshots), with manual **Backup Now**, `.sqlite` download, and cleanup inside **Default Values**.

---

## Multi-Provider AI Models
- **Google Gemini & Gemma 4:** `gemini-flash-lite-latest` (`Fastest • ~4s`, Recommended Default), `gemini-4-helium` (`Deep • ~60s`), `gemini-flash-latest` (`Thinking • ~40s`), `gemini-4-hydrogen` (`Max Reasoning • ~65s`), `gemma-4-26b-a4b-it`
- **OpenRouter (Free Vision):** `nvidia/nemotron-3.5-super-vl:free`
- **Z.AI (Zhipu GLM):** `glm-5.3-flash`

---

## Quick Start (Windows)

### 1. Configure Environment Variables
Copy `Backend/.env.example` to `Backend/.env` and add at least one AI API key:

```env
PORT=11440

# Google Gemini API Key (https://aistudio.google.com/)
GEMINI_API_KEY=your_gemini_api_key_here

# OpenRouter API Key (Optional - Free Vision Models)
OPEN_ROUTER_API_KEY=your_openrouter_api_key_here

# Z.AI API Key (Optional)
Z_AI=your_zai_api_key_here
```

### 2. Build the App (First Time or After Code Changes)
Double-click **`Build App.bat`** to install dependencies (`Backend` & `Frontend`) and compile the production frontend bundle (`Frontend/dist`).

### 3. Start & Stop
- **`Start Invoice Extractor.bat`**: Launches the unified server silently (`Start Silent.vbs`) and opens **[http://localhost:11440](http://localhost:11440)**.
- **`Stop Invoice Extractor.bat`**: Cleanly stops the background server listening on port `11440`.

---

## Tech Stack & Architecture

| Layer | Technology | Details |
| :--- | :--- | :--- |
| **Frontend** | React + TypeScript + Vite 8 + Tailwind CSS | Lazy-split chunks built into `Frontend/dist` and served by Express |
| **Backend** | Node.js + Express | Unified server on port `11440` (`Backend/server.js`) |
| **Database** | SQLite (`better-sqlite3`) | `invoice_history`, `products_master`, `partners`, `barcode_aliases`, plus daily online `db.backup()` snapshots |
| **Documents & Export** | `pdfjs-dist`, `pdf-lib`, `sharp`, `xlsx`, `exceljs`, `jszip` | X-column deterministic PDFs, parallel Q90 `4:4:4` image cleanup, deterministic sheet parsing, native ERP `.xlsx` + bulk `.zip` + multi-sheet reports |
| **AI SDK** | `@google/genai` + OpenAI-compatible HTTP | Strict Gemini `responseSchema`, Gemma 4, OpenRouter, and Z.AI |
