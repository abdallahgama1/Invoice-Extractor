import express from 'express';
import {
  listPartners,
  upsertPartner,
  updatePartnerRule,
  deletePartner,
  deletePartnersBulk,
  resetPartnersToDefault,
  migrateLocalPartners,
} from '../services/partnerStoreService.js';

const router = express.Router();

// GET /api/partners?type=supplier|customer|agent
router.get('/', (req, res) => {
  try {
    const type = req.query?.type || null;
    res.json(listPartners(type));
  } catch (err) {
    console.error('[Partners API] GET / error:', err);
    res.status(500).json({ error: 'Failed to load partners from database.' });
  }
});

// POST /api/partners (create or update)
router.post('/', (req, res) => {
  try {
    const saved = upsertPartner(req.body);
    res.json(saved);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to save partner.' });
  }
});

// PATCH /api/partners/:type/:code/rule
router.patch('/:type/:code/rule', (req, res) => {
  try {
    const { type, code } = req.params;
    const { aiPromptNotes } = req.body || {};
    const updated = updatePartnerRule(code, type, aiPromptNotes || '');
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to update partner AI rule.' });
  }
});

// DELETE /api/partners/:type/:code
router.delete('/:type/:code', (req, res) => {
  try {
    const { type, code } = req.params;
    deletePartner(code, type);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete partner.' });
  }
});

// POST /api/partners/bulk-delete
router.post('/bulk-delete', (req, res) => {
  try {
    const items = req.body?.items || [];
    const deleted = deletePartnersBulk(items);
    res.json({ success: true, deleted });
  } catch (err) {
    res.status(500).json({ error: 'Failed to bulk delete partners.' });
  }
});

// POST /api/partners/reset
router.post('/reset', (req, res) => {
  try {
    const partners = resetPartnersToDefault();
    res.json({ success: true, partners });
  } catch (err) {
    res.status(500).json({ error: 'Failed to reset partners to ERP defaults.' });
  }
});

// POST /api/partners/migrate-local
router.post('/migrate-local', (req, res) => {
  try {
    const localList = req.body?.partners || [];
    const result = migrateLocalPartners(localList);
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('[Partners API] migrate-local error:', err);
    res.status(500).json({ error: 'Failed to migrate local partners.' });
  }
});

export default router;
