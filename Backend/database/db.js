import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize DB in the project root
const dbPath = path.resolve(__dirname, '../database.sqlite');
const db = new Database(dbPath, { 
  verbose: process.env.DEBUG === 'true' ? console.log : null 
});

export const initDB = () => {
  const createTableQuery = `
    CREATE TABLE IF NOT EXISTS invoice_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_number TEXT,
      invoice_date TEXT,
      bill_type TEXT,
      partner_id INTEGER,
      store_id INTEGER,
      agent_id INTEGER,
      f_date TEXT,
      status TEXT,
      line_items TEXT,
      image_path TEXT,
      prompt_notes TEXT,
      invoice_grand_total REAL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `;
  
  db.exec(createTableQuery);

  const createProductsTableQuery = `
    CREATE TABLE IF NOT EXISTS products_master (
      barcode TEXT PRIMARY KEY,
      item_name TEXT,
      category TEXT,
      sub_category TEXT,
      packing_unit TEXT,
      cost_price REAL,
      selling_price REAL
    )
  `;
  db.exec(createProductsTableQuery);

  const createPartnersTableQuery = `
    CREATE TABLE IF NOT EXISTS partners (
      code TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('supplier', 'customer', 'agent')),
      name TEXT NOT NULL,
      tax_number TEXT,
      phone TEXT,
      address TEXT,
      notes TEXT,
      ai_prompt_notes TEXT,
      is_custom INTEGER DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (code, type)
    )
  `;
  db.exec(createPartnersTableQuery);

  const createAliasesTableQuery = `
    CREATE TABLE IF NOT EXISTS barcode_aliases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      partner_id TEXT NOT NULL DEFAULT '*',
      bill_type TEXT NOT NULL DEFAULT 'OrderBills',
      source_barcode TEXT NOT NULL,
      target_barcode TEXT NOT NULL,
      usage_count INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(partner_id, bill_type, source_barcode)
    )
  `;
  db.exec(createAliasesTableQuery);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_history_created_at ON invoice_history(created_at DESC)`);

  // Migration: add f_date and prompt_notes columns if they don't exist (for existing databases)
  try {
    const columns = db.pragma('table_info(invoice_history)');
    const hasF_date = columns.some(col => col.name === 'f_date');
    if (!hasF_date) {
      db.exec(`ALTER TABLE invoice_history ADD COLUMN f_date TEXT`);
      console.log('Migration: Added f_date column to invoice_history.');
    }
    const hasPromptNotes = columns.some(col => col.name === 'prompt_notes');
    if (!hasPromptNotes) {
      db.exec(`ALTER TABLE invoice_history ADD COLUMN prompt_notes TEXT`);
      console.log('Migration: Added prompt_notes column to invoice_history.');
    }
    const hasGrandTotal = columns.some(col => col.name === 'invoice_grand_total');
    if (!hasGrandTotal) {
      db.exec(`ALTER TABLE invoice_history ADD COLUMN invoice_grand_total REAL`);
      console.log('Migration: Added invoice_grand_total column to invoice_history.');
    }
  } catch (e) {
    console.error('Migration error (invoice_history):', e);
  }
  
  // Clean up legacy mock data and normalize null bill_types
  try {
    db.exec(`
      UPDATE invoice_history SET partner_id = NULL WHERE partner_id IN (204, 101);
      UPDATE invoice_history SET bill_type = 'OrderBills' WHERE bill_type IS NULL OR bill_type = '';
    `);
  } catch (e) {
    console.error("Migration cleanup error:", e);
  }

  console.log("SQLite DB Initialized: invoice_history table ready.");
};

export default db;
