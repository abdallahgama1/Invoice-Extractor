# Technical Specification Document: Automated Invoice ERP Ingestion Pipeline

This document establishes the official design specification, procedural scope, and technical risk assessment for the internal **Invoice Extraction & Excel Transformation Tool**.

---

## 1. Problem Statement & Operational Bottlenecks

The current operational workflow relies on manually uploading physical invoice images to an ad-hoc LLM chat interface, parsing raw string data, and text copying into legacy ERP template spreadsheets (`SalesBills.xlsx` and `OrderBills.xlsx`).

This manual pathway presents three operational failure points:

1. **Relational Table Splitting Friction:** Invoices are inherently raw flat lists, but the destination ERP system demands a relational schema split across two distinct worksheets (a master header sheet and a detail line-items sheet) per transaction file.
2. **Schema and Case Sensitivity Rejection:** The destination system's Excel importer enforces rigid formatting requirements and strict, inconsistent column naming conventions. A single lowercase/uppercase error (e.g., entering `parcodunit_ex` instead of `parcodunit_Ex`) triggers silent import crashes.
3. **Data Quality Degradation:** Hand-pasting raw text data from chat windows leads to human transcription bugs, numeric conversions turning into text fields (e.g., `"12"` instead of `12`), and zero visibility into extraction errors prior to ERP ingestion.

---

## 2. System Scope (What We Are Handling)

The engineered solution introduces a unified, single-purpose web tool that isolates the entire file lifecycle into a continuous data pipeline:

```
[Invoice Image File] ──> [Structured AI OCR] ──> [Dual-Panel Verification UI] ──> [Relational Excel Generator]

```

### Core Ingestion Pillars

* **Multimodal Structural Extraction:** Intercepting image uploads, processing them as clean base64 data strings, and passing them to `gemini-2.5-flash` accompanied by an explicit JSON schema layout to capture global values (Date, Invoice Numbers) along with looping row blocks (Barcodes, Quantities).
* **System State & Parameter Management:** Overriding implicit data dependencies within the interface. The tool provides manual configuration for database system values like `Store ID`, `Agent ID`, and partner associations (`Supplier ID` / `Customer ID`) using interactive UI selects rather than asking the LLM to guess them.
* **The Split-Screen Human Workspace:** A side-by-side verification view rendering the original document directly adjacent to an editable data grid. This preserves a "human-in-the-loop" step to rapidly patch bad characters before any filesystem export happens.
* **Dynamic Document Compiling:** Intercepting the validated frontend state array and programmatically writing a real multi-sheet binary `.xlsx` stream with perfect structural properties corresponding to the chosen document target type.

---

## 3. Structural Mapping Blueprint

The engine handles two strictly defined target formats based on the operational direction of the transaction:

### Target A: Supplier Invoices (`OrderBills.xlsx`)

| Sheet Name | Required Target Header | Source Data / System Origin | Data Type | Constraint / Default Value |
| --- | --- | --- | --- | --- |
| **OrderBills** | `OrderBillID` | Automated System Placeholder | Integer | Must be `0` |
|  | `F_Date` | Current System Date | String | Format: `YYYY-MM-DD` |
|  | `SuppID` | Frontend Dropdown Selection | Integer | Corresponds to System Vendor ID |
|  | `OrderAgentID` | Global Configuration Value | Integer | Default: `302` |
|  | `discount` / `pay` / `depay` | Hardcoded Initial Defaults | Integer | Default: `0` |
|  | `F_Pur_inv_orginal` | Extracted Invoice Serial Number | String | Raw text alphanumeric tracking string |
|  | `F_Store_ID` | Branch Selection Override | Integer | Default: `1` |
|  | `SalesBillID` | Cross-Reference Flag | Integer | Default: `0` |
|  | `F_Date_Supp` | Extracted Invoice Date | String | Must match master `F_Date` exactly |
| **OrderDetails** | `F_RowNo` | Auto-increment Sequence | Integer | Starts at `1`, increments by 1 per item |
|  | `Qnty` | Extracted Line Item Quantity | Integer | Strictly numeric, zero text suffixes |
|  | `parcodunit_Ex` | Extracted Line Barcode / SKU | String | **Strict Mixed Casing enforced** |

### Target B: Customer Invoices (`SalesBills.xlsx`)

| Sheet Name | Required Target Header | Source Data / System Origin | Data Type | Constraint / Default Value |
| --- | --- | --- | --- | --- |
| **SalesBills** | `F_Date` | Current System Date | String | Format: `YYYY-MM-DD` |
|  | `F_DisCountRatCharge` / `F_DisCountRat` | Hardcoded Initial Defaults | Integer | Default: `0` |
|  | `CustID` | Frontend Dropdown Selection | Integer | Corresponds to System Client ID |
|  | `SalesAgentID` | Global Configuration Value | Integer | Default: `302` |
|  | `Pay` / `F_Cash` | Hardcoded Initial Defaults | Integer | Default: `0` |
|  | `F_N_Pay` | System Credit/Cash Flag | Integer | Default: `1` |
|  | `F_Store_ID` | Branch Selection Override | Integer | Default: `1` |
| **SalesDetails** | `F_RowNo` | Auto-increment Sequence | Integer | Starts at `1`, increments by 1 per item |
|  | `parcodunit_EX` | Extracted Line Barcode / SKU | String | **Strict Uppercase Casing enforced** |
|  | `Qnty` | Extracted Line Item Quantity | Integer | Strictly numeric, zero text suffixes |
|  | `F_Discount` | Empty Schema Cell | String | Must equal empty string `""` or `0` |

---

## 4. Technical Risks, Challenges, and Mitigations

```
+------------------------------------------------------------------------------------------------------+
|                                    RISK & CHALLENGE MATRIX                                           |
+------------------------------------+-----------------------------------------------------------------+
| CHALLENGE                          | MITIGATION STRATEGY                                             |
+------------------------------------+-----------------------------------------------------------------+
| Case-Insensitive Schema Crashing   | Abstract sheet initialization using hardcoded column token      |
|                                    | lists inside automated schema mappers (exceljs).                |
+------------------------------------+-----------------------------------------------------------------+
| Optical Barcode Deformities        | Enforce client-side cell validation highlighting non-standard   |
|                                    | alphanumeric strings via red regex borders in shadcn.           |
+------------------------------------+-----------------------------------------------------------------+
| Multi-Page Row Disconnect          | Instruct Gemini to process tables holistically and return lists |
|                                    | skipping summary layout text blocks entirely.                   |
+------------------------------------+-----------------------------------------------------------------+
| Localization Date Discrepancies    | Implement a defensive parser cleaning local formats, translating|
|                                    | Arabic months, and forcing YYYY-MM-DD validation.               |
+------------------------------------+-----------------------------------------------------------------+

```

### Challenge 1: Sheet Schema Inconsistency (The Casing Trap)

The ERP schema contains structural inconsistencies between file definitions. In `OrderDetails`, the SKU column header is labeled `parcodunit_Ex`, while in `SalesDetails`, it shifts to `parcodunit_EX`.

* **The Risk:** Hand-assembling or passing unstructured output arrays will eventually trigger validation failures if column cases drift.
* **Mitigation:** Insulate the data payload from manual naming. The AI model extracts raw universal parameters (`barcode`, `quantity`). The backend spreadsheet compiler (`exceljs`) acts as an isolation layer, using static configurations to inject values into the explicitly named header rows.

### Challenge 2: Optical Barcode Distortion (OCR Read Errors)

Thermal paper fading, wrinkles, or skewed image captures can lead to character confusion (e.g., misreading `0` as `O`, or `1` as `I`).

* **The Risk:** Bad barcodes result in ghost inventory matches inside the ERP database.
* **Mitigation:** Build real-time pattern validation directly into the frontend web preview cells using custom regex formulas. If a cell contains unexpected characters or spaces, flag it with an explicit visual warning (like a red border) to catch your eye before download.

### Challenge 3: Table Truncation Across Multi-Page Invoices

Invoices containing dozens of line items span across multiple physical pages, repeating table headers or breaking layouts midway through list structures.

* **The Risk:** The AI model might halt extraction early, skip line rows at page breaks, or accidental treat subtotal headers as standard product line items.
* **Mitigation:** Use strict system instructions that command the multi-modal agent to look beyond initial table boundaries, ignore layout summary artifacts, and extract every discovered item sequence into a single flat JSON list.

### Challenge 4: Date String Localization Anomalies

Invoices from local suppliers utilize varied localized formatting rules, including regional day/month placement variations (`DD/MM/YYYY` vs `MM/DD/YYYY`), textual Arabic month namings, or alternative local calendar tracking styles.

* **The Risk:** Injecting non-standard text timestamps straight into the Excel cells causes processing crashes down the line.
* **Mitigation:** The frontend workspace uses defensive sanitization logic. The application filters the date string value through a normalization middleware that catches common local layout variations and safely translates them into a compliant, machine-readable `YYYY-MM-DD` string.

---