import express from 'express';
import db, { computeLineSummary } from '../database/db.js';
import fs from 'fs/promises';
import path from 'path';

const router = express.Router();

// GET /api/history
// Select all rows from invoice_history ordered by created_at DESC. (Exclude the heavy line_items column).
router.get('/', (req, res, next) => {
  try {
    const stmt = db.prepare(`
      SELECT id, invoice_number, invoice_date, bill_type, partner_id, store_id, agent_id, f_date, status, item_count, total_amount, invoice_grand_total, created_at 
      FROM invoice_history 
      ORDER BY created_at DESC
    `);
    const history = stmt.all();
    res.json(history);
  } catch (error) {
    next(error);
  }
});

// POST /api/history
// Create a new invoice record (Initial Save on routing to Studio)
router.post('/', (req, res, next) => {
  try {
    const {
      bill_type = 'OrderBills',
      partner_id = null,
      agent_id = null,
      store_id = 1,
      invoice_number = '',
      invoice_date = new Date().toISOString().split('T')[0],
      f_date = new Date().toISOString().split('T')[0],
      status = 'draft',
      line_items = [],
    } = req.body || {};

    const { itemCount, totalAmount } = computeLineSummary(line_items);

    const stmt = db.prepare(`
      INSERT INTO invoice_history (invoice_number, invoice_date, bill_type, partner_id, agent_id, store_id, f_date, status, line_items, item_count, total_amount)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
      invoice_number,
      invoice_date,
      bill_type,
      partner_id ? Number(partner_id) : null,
      agent_id ? Number(agent_id) : null,
      Number(store_id) || 1,
      f_date,
      status,
      JSON.stringify(line_items),
      itemCount,
      totalAmount
    );

    const newId = result.lastInsertRowid;
    const newRecord = db.prepare('SELECT * FROM invoice_history WHERE id = ?').get(newId);
    if (newRecord && newRecord.line_items) {
      try {
        newRecord.line_items = JSON.parse(newRecord.line_items);
      } catch (e) {}
    }

    res.status(201).json(newRecord);
  } catch (error) {
    next(error);
  }
});

// GET /api/history/:id
// Select a single row by ID and JSON.parse() the line_items column
router.get('/:id', (req, res, next) => {
  try {
    const stmt = db.prepare('SELECT * FROM invoice_history WHERE id = ?');
    const record = stmt.get(req.params.id);
    
    if (!record) {
      return res.status(404).json({ error: 'History record not found' });
    }

    if (record.line_items) {
      try {
        record.line_items = JSON.parse(record.line_items);
      } catch (e) {
        console.error('Failed to parse line_items JSON:', e);
      }
    }

    if (record.image_path) {
      try {
        if (record.image_path.startsWith('[')) {
          record.image_paths = JSON.parse(record.image_path);
          record.image_path = record.image_paths[0] || '';
        } else {
          record.image_paths = [record.image_path];
        }
      } catch (e) {
        record.image_paths = [record.image_path];
      }
    } else {
      record.image_paths = [];
    }
    
    res.json(record);
  } catch (error) {
    next(error);
  }
});

// PATCH /api/history/:id
// Update invoice metadata fields dynamically
router.patch('/:id', (req, res, next) => {
  try {
    const id = req.params.id;
    const {
      bill_type,
      partner_id,
      agent_id,
      store_id,
      invoice_number,
      invoice_date,
      f_date,
      status,
      line_items,
      prompt_notes,
      invoice_grand_total,
    } = req.body;

    const updates = [];
    const params = [];

    if (bill_type !== undefined) {
      updates.push('bill_type = ?');
      params.push(bill_type);
    }
    if (partner_id !== undefined) {
      updates.push('partner_id = ?');
      params.push(partner_id === null || partner_id === '' ? null : Number(partner_id));
    }
    if (agent_id !== undefined) {
      updates.push('agent_id = ?');
      params.push(agent_id === null || agent_id === '' ? null : Number(agent_id));
    }
    if (store_id !== undefined) {
      updates.push('store_id = ?');
      params.push(Number(store_id) || 1);
    }
    if (invoice_number !== undefined) {
      updates.push('invoice_number = ?');
      params.push(invoice_number);
    }
    if (invoice_date !== undefined) {
      updates.push('invoice_date = ?');
      params.push(invoice_date);
    }
    if (f_date !== undefined) {
      updates.push('f_date = ?');
      params.push(f_date);
    }
    if (status !== undefined) {
      updates.push('status = ?');
      params.push(status);
    }
    if (line_items !== undefined) {
      const { itemCount, totalAmount } = computeLineSummary(line_items);
      updates.push('line_items = ?');
      params.push(typeof line_items === 'string' ? line_items : JSON.stringify(line_items));
      updates.push('item_count = ?');
      params.push(itemCount);
      updates.push('total_amount = ?');
      params.push(totalAmount);
    }
    if (prompt_notes !== undefined) {
      updates.push('prompt_notes = ?');
      params.push(prompt_notes);
    }
    if (invoice_grand_total !== undefined) {
      updates.push('invoice_grand_total = ?');
      params.push(invoice_grand_total === null || invoice_grand_total === '' ? null : Number(invoice_grand_total));
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields provided to update.' });
    }

    params.push(id);
    const updateQuery = `UPDATE invoice_history SET ${updates.join(', ')} WHERE id = ?`;
    const stmt = db.prepare(updateQuery);
    const result = stmt.run(...params);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'History record not found' });
    }

    const updatedRecord = db.prepare('SELECT * FROM invoice_history WHERE id = ?').get(id);
    if (updatedRecord && updatedRecord.line_items) {
      try {
        updatedRecord.line_items = JSON.parse(updatedRecord.line_items);
      } catch (e) {
        console.error('Failed to parse line_items JSON:', e);
      }
    }

    res.json({ message: 'Record updated successfully', record: updatedRecord });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/history/:id
// Delete the record from the table by ID and clean up storage
router.delete('/:id', async (req, res, next) => {
  try {
    const id = req.params.id;
    const stmt = db.prepare('DELETE FROM invoice_history WHERE id = ?');
    const result = stmt.run(id);
    
    if (result.changes === 0) {
      return res.status(404).json({ error: 'History record not found' });
    }
    
    // Clean up files on disk
    try {
      const invoiceDir = path.join(process.cwd(), 'storage', `invoice_${id}`);
      await fs.rm(invoiceDir, { recursive: true, force: true });
    } catch (fsError) {
      console.error(`Failed to delete storage directory for invoice ${id}:`, fsError);
    }
    
    res.json({ message: 'Record deleted successfully' });
  } catch (error) {
    next(error);
  }
});

export default router;
