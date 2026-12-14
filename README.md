# Invoice Extractor

A full-stack application for automated invoice data extraction using multimodal AI (**Google Gemini**, **OpenRouter**, and **Z.AI**), featuring live Master Product Sheet validation, an interactive verification workspace, and ERP-ready Excel exports (`OrderBills.xlsx` / `SalesBills.xlsx`).

---

## Features

- **Multi-Provider AI Extraction:**
  - **Google Gemini:** `gemini-flash-lite-latest` (Recommended Default), `gemini-flash-latest`, `gemini-4-hydrogen`
  - **OpenRouter (Free Vision):** `dots-studio/dots-3-note-preview:free`
  - **Z.AI (Zhipu GLM):** `glm-5.3-flash`
  - Custom model ID support directly from the UI selector.
- **Multi-Format Document Support:** Upload single or multi-page **Images** (`.jpg`, `.png`, `.webp`), **PDFs**, and **Spreadsheets** (`.xlsx`, `.xls`, `.csv`).
- **Arabic & RTL Intelligence:**
  - Automatic conversion of Eastern Arabic/Persian numerals (`٠-٩`) to standard Western digits (`0-9`).
  - High-resolution vision (`MEDIA_RESOLUTION_HIGH`) and deterministic output (`temperature: 0`).
  - Smart barcode resolution against the Master Product Sheet (including embedded EAN-13 codes and RTL-inverted local accessory codes like `8-BR-6` / `7-BT-1`).
- **Live Master Product Validation:**
  - Instantly highlights missing/unrecognized barcodes in **red** with a `Missing` badge inside the workspace grid before exporting.
  - Compares extracted unit prices (reverse-calculated from `total / quantity`) against Master Cost prices.
- **ERP-Ready Excel Export:**
  - Generates `OrderBills.xlsx` (Purchase Orders) or `SalesBills.xlsx` (Sales Invoices) with an additional `extracted invoice` audit sheet where unfound items are highlighted in red.
- **Persistent History & Partners:** SQLite storage (`Backend/database.sqlite`) for invoice history, customers/suppliers, and the Master Product catalog.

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
| **Backend** | Node.js + Express | Runs on port `11440` (`Backend/server.js`) |
| **Database** | SQLite (`better-sqlite3`) | Stores `invoice_history` and `products_master` |
| **Excel / CSV** | `exceljs` + `xlsx` (SheetJS) | Parses `.xls`/`.xlsx`/`.csv` and exports formatted `.xlsx` |
| **AI SDK** | `@google/genai` + OpenAI-compatible HTTP | Supports Gemini, OpenRouter, and Z.AI |
