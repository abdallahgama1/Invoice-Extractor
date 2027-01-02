import express from 'express';
import fs from 'fs';
import {
  listBackups,
  createBackup,
  deleteBackup,
  resolveSafeBackupPath,
} from '../services/backupService.js';

const router = express.Router();

// GET /api/backups
router.get('/', async (req, res, next) => {
  try {
    const info = await listBackups();
    res.json(info);
  } catch (err) {
    next(err);
  }
});

// POST /api/backups/create
router.post('/create', async (req, res, next) => {
  try {
    const created = await createBackup('manual');
    const info = await listBackups();
    res.status(201).json({ backup: created, ...info });
  } catch (err) {
    next(err);
  }
});

// GET /api/backups/:filename/download
router.get('/:filename/download', (req, res, next) => {
  try {
    const fullPath = resolveSafeBackupPath(req.params.filename);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Backup file not found' });
    }
    res.download(fullPath, req.params.filename);
  } catch (err) {
    if (err.message?.includes('Invalid backup')) {
      return res.status(400).json({ error: err.message });
    }
    next(err);
  }
});

// DELETE /api/backups/:filename
router.delete('/:filename', async (req, res, next) => {
  try {
    await deleteBackup(req.params.filename);
    const info = await listBackups();
    res.json({ success: true, ...info });
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: err.message });
    if (err.message?.includes('Invalid backup')) return res.status(400).json({ error: err.message });
    next(err);
  }
});

export default router;
