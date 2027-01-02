import express from 'express';
import {
  buildReportsOverview,
  generateReportsExcelBuffer,
} from '../services/reportsService.js';

const router = express.Router();

// GET /api/reports/overview?range=ALL|THIS_MONTH|30D|90D|THIS_YEAR&minChangePct=5
router.get('/overview', (req, res, next) => {
  try {
    const range = String(req.query?.range || 'ALL').toUpperCase();
    const minChangePct = Number(req.query?.minChangePct) || 5;
    const data = buildReportsOverview({ range, minChangePct });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// GET /api/reports/export?range=...&minChangePct=5
router.get('/export', async (req, res, next) => {
  try {
    const range = String(req.query?.range || 'ALL').toUpperCase();
    const minChangePct = Number(req.query?.minChangePct) || 5;
    const buffer = await generateReportsExcelBuffer({ range, minChangePct });
    const today = new Date().toISOString().slice(0, 10);

    res.setHeader('Content-Disposition', `attachment; filename="Invoice_Reports_${today}.xlsx"`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

export default router;
