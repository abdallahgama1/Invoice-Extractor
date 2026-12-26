# Invoice Extractor

A full-stack application for high-accuracy, high-speed invoice data extraction using multimodal AI (**Google Gemini / Gemma 4**, **OpenRouter**, and **Z.AI**), featuring a hybrid digital-PDF & deterministic-spreadsheet pipeline, in-memory fuzzy Master Product validation, supplier price-variance alerts, background batch queueing, and ERP-ready Excel exports (`OrderBills.xlsx` / `SalesBills.xlsx`).

---

## Key Features

### Smart Multi-Format Extraction Pipeline
- **Deterministic Spreadsheets (`.xlsx`, `.xls`, `.csv`):** AI inspects only a compact preview to map column indices (including optional `fallbackBarcodeCol` and custom prompt notes), then Node parses every row deterministically with SheetJS (`raw: true` — zero dropped rows and zero scientific notation on 13-digit EAN barcodes).
- **Deterministic X-Column Digital PDFs & Parallel Vision PDFs:** Projects `pdfjs-dist` `(x, y, width)` coordinates onto an aligned column grid across all pages—sending only a compact preview to AI once and parsing all pages/rows deterministically in Node (`~2–3s` for 14-page / 263-item bills with automatic fallback to batched digital-text AI on wrapped/complex discount tables, and `pdf-lib` 4-page parallel Vision chunking on scanned PDFs).
- **Camera Photo Pre-Processing (`sharp`) & Multi-Photo Batching:** Automatically fixes EXIF orientation, normalizes low-light contrast, sharpens text/barcode digits, and caps oversized photos to `2200px` before sending to Vision (`MEDIA_RESOLUTION_HIGH`), while archiving original untouched uploads in `Backend/storage/`.
- **Grand Total Auto-Audit & Auto-Escalation Self-Check:** Captures the printed invoice footer total, compares `Σ(line totals)` in the summary bar, and automatically runs a single escalated verification pass (e.g. `Gemini Flash-Lite` → `Gemini 4 Helium`, skipping rounding and Egyptian 14% VAT differences) that is accepted **only** if it strictly reduces the discrepancy.

### Multi-Provider AI Models & Custom Rules
- **Google Gemini & Gemma 4:** `gemini-flash-lite-latest` (Recommended Default), `gemini-4-helium`, `gemini-flash-latest`, `gemini-4-hydrogen`, `gemma-4-26b-a4b-it`
- **OpenRouter (Free Vision):** `nvidia/nemotron-3.5-super-vl:free`
- **Z.AI (Zhipu GLM):** `glm-5.3-flash`
- **Custom AI Prompt Notes & Per-Supplier Rules:** Attach one-off extraction instructions before uploading or when re-extracting, or save default AI extraction rules per Supplier/Customer in SQLite (or directly from the Re-extract dialog).
- **Zero-AI Local Supplier Auto-Detection:** Matches digital PDF and spreadsheet headers locally (`< 1ms`, zero extra AI tokens) against SQLite partners to pre-select `SuppID`/`CustID` and automatically apply that supplier's saved AI rule.

### Master Product Intelligence & Fast Review Workspace
- **In-Memory 46k+ Product Index (`masterSearchService.js`):** Sub-millisecond exact, leading-zero, hyphen-stripped, and RTL local accessory (`8-BR-6` / `7-BT-1`) resolution, plus pigeonhole half-barcode Levenshtein (≤ 2) and Arabic/English token matching.
- **1-Click `Fix?` Fuzzy Suggestions + Full Catalog Search + Learned Barcode Aliases:** Red **`Missing`** rows surface clickable 1-click suggestions (`1-digit typo`, `2-digit typo`, `Name match`) and a live **Search Master Product Catalog** dialog across all products. Every fix is automatically learned per supplier in SQLite (`barcode_aliases`, with 1-click Undo and full management in **Default Values**) and auto-applied on future invoices.
- **Missing-Only & Price-Alerts Grid Filters:** Toggle directly from the toolbar to review only missing barcodes or supplier price hikes/drops exceeding your configurable **Price Variance Alert Threshold** (default `±5%` in **Default Values**).
- **Lag-Free Large Grid:** `React.memo` row rendering and persisted-field signature auto-save diffing keep 250+ row invoices instant to edit.
- **Background Batch Upload Queue:** Upload multiple separate supplier invoices from the Dashboard and process them sequentially in the background with live progress, retry controls, and instant click-to-open review.

### ERP-Ready Excel Export & Persistent SQLite Storage
- Generates `OrderBills.xlsx` (Purchase Orders) or `SalesBills.xlsx` (Sales Invoices) plus an `extracted invoice` audit sheet highlighting unrecognized items in red.
- SQLite (`Backend/database.sqlite`) persists `invoice_history`, `products_master`, `partners`, and `barcode_aliases` (with automatic migration from legacy browser storage).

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
Double-click **`Build App.bat`** to:
- Install/update Backend dependencies (`Backend\npm install`)
- Install/update Frontend dependencies (`Frontend\npm install`)
- Build the Frontend production bundle (`Frontend\dist`)

### 3. Start the App
Double-click **`Start Invoice Extractor.bat`** to:
- Launch the unified Backend + Frontend server silently in the background (`Start Silent.vbs`)
- Open the application automatically in your browser at **[http://localhost:11440](http://localhost:11440)**

### 4. Stop the App
Double-click **`Stop Invoice Extractor.bat`** to cleanly terminate the background server listening on port `11440`.

---

## Tech Stack & Architecture

| Layer | Technology | Details |
| :--- | :--- | :--- |
| **Frontend** | React + TypeScript + Vite + Tailwind CSS | Built into `Frontend/dist` and served by Express |
| **Backend** | Node.js + Express | Unified server on port `11440` (`Backend/server.js`) |
| **Database** | SQLite (`better-sqlite3`) | Stores `invoice_history`, `products_master`, `partners`, and `barcode_aliases` |
| **PDF, Images & Sheets** | `pdfjs-dist`, `pdf-lib`, `sharp`, `xlsx` (SheetJS), `exceljs` | X-column deterministic PDFs, `sharp` photo cleanup, deterministic sheet parsing, and formatted ERP `.xlsx` export |
| **AI SDK** | `@google/genai` + OpenAI-compatible HTTP | Strict Gemini `responseSchema`, Gemma 4, OpenRouter, and Z.AI |
