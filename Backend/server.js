import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import apiRoutes from './routes/api.js';
import historyRoutes from './routes/history.js';
import productsRoutes from './routes/products.js';
import partnersRoutes from './routes/partners.js';
import aliasesRoutes from './routes/aliases.js';
import backupsRoutes from './routes/backups.js';
import reportsRoutes from './routes/reports.js';
import { initDB } from './database/db.js';
import { seedPartnersIfEmpty } from './services/partnerStoreService.js';
import { loadAliases } from './services/barcodeAliasService.js';
import { scheduleDailyBackups } from './services/backupService.js';

// Initialize DB, seed default ERP partners, load learned barcode aliases, and schedule daily backups
initDB();
seedPartnersIfEmpty();
loadAliases();
scheduleDailyBackups();

const app = express();
const PORT = process.env.PORT || 11440;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(cors());
app.use(express.json());
app.use('/storage', express.static(path.join(__dirname, 'storage')));

// Routes
app.use('/api', apiRoutes);
app.use('/api/history', historyRoutes);
app.use('/api/products', productsRoutes);
app.use('/api/partners', partnersRoutes);
app.use('/api/aliases', aliasesRoutes);
app.use('/api/backups', backupsRoutes);
app.use('/api/reports', reportsRoutes);

// Serve Frontend Build
const frontendDistPath = path.join(__dirname, '../Frontend/dist');
app.use(express.static(frontendDistPath));

// Return 404 for any unmatched API routes
app.use('/api/*', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: err.message || 'Internal Server Error' });
});

// Serve Frontend Build (catch-all for SPA navigation)
app.get('*', (req, res) => {
  res.sendFile(path.join(frontendDistPath, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
