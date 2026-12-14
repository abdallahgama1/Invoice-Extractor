# Invoice Extractor

A full-stack application for automated invoice data extraction using Google Gemini AI, featuring an interactive verification workspace and Excel export.

---

## Quick Start (Windows)

### 1. One-Click Launch
Double-click **`start.bat`** (or run `.\start.bat` in terminal) to:
- Automatically verify Node.js and npm
- Automatically install dependencies (`node_modules`) if missing
- Automatically start the Backend Express server on port **8080**
- Automatically start the Frontend Vite dev server on port **5173**
- Automatically open the web application in your default browser

### 2. Stop All Services
- Run **`stop.bat`**, or
- Press `[S]` in the `start.bat` launcher menu, or
- Close the server terminal windows

---

## Services & Ports

| Service | Technology | Port / URL |
| :--- | :--- | :--- |
| **Frontend** | React + TypeScript + Vite + Tailwind | [http://localhost:5173](http://localhost:5173) |
| **Backend** | Express + SQLite + Gemini GenAI | [http://localhost:8080](http://localhost:8080) |

---

## AI Configuration (Optional)
To use the AI Invoice Extraction feature:
1. Open [Backend/.env](file:///Backend/.env)
2. Add your Google Gemini API key:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   ```
3. Restart the backend.
