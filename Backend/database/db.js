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

  // Migration: add f_date column if it doesn't exist (for existing databases)
  try {
    const columns = db.pragma('table_info(invoice_history)');
    const hasF_date = columns.some(col => col.name === 'f_date');
    if (!hasF_date) {
      db.exec(`ALTER TABLE invoice_history ADD COLUMN f_date TEXT`);
      console.log('Migration: Added f_date column to invoice_history.');
    }
  } catch (e) {
    console.error('Migration error (f_date):', e);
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
