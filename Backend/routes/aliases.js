import express from 'express';
import {
  listBarcodeAliases,
  saveBarcodeAlias,
  deleteBarcodeAlias,
} from '../services/barcodeAliasService.js';

const router = express.Router();

// GET /api/aliases?partnerId=...
router.get('/', (req, res) => {
  try {
    const partnerId = req.query?.partnerId || null;
    res.json(listBarcodeAliases(partnerId));
  } catch (err) {
    console.error('[Aliases API] GET / error:', err);
    res.status(500).json({ error: 'Failed to load learned barcode aliases.' });
  }
});

// POST /api/aliases
router.post('/', (req, res) => {
  try {
    const { partnerId, billType, sourceBarcode, targetBarcode } = req.body || {};
    const saved = saveBarcodeAlias({ partnerId, billType, sourceBarcode, targetBarcode });
    res.json({ success: true, alias: saved });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to save barcode alias.' });
  }
});

// DELETE /api/aliases/:id
router.delete('/:id', (req, res) => {
  try {
    const deleted = deleteBarcodeAlias(req.params.id);
    res.json({ success: deleted });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete barcode alias.' });
  }
});

export default router;
