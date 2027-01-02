import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import db from '../database/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BACKEND_ROOT = path.resolve(__dirname, '..');
const DB_FILE_PATH = path.join(BACKEND_ROOT, 'database.sqlite');
const BACKUP_DIR = path.join(BACKEND_ROOT, 'backups');
const MAX_BACKUPS = 14;
const SAFE_BACKUP_NAME_RE = /^database_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}_(?:auto|manual)\.sqlite$/;

let backupInFlight = null;

const formatTimestamp = (d = new Date()) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
};

const getTodayDateKey = (d = new Date()) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const ensureBackupDir = async () => {
  await fsp.mkdir(BACKUP_DIR, { recursive: true });
};

/**
 * Resolves a validated backup filename strictly inside Backend/backups/.
 * Throws if the filename contains traversal or invalid characters.
 */
export const resolveSafeBackupPath = (filename) => {
  const name = String(filename || '').trim();
  if (!SAFE_BACKUP_NAME_RE.test(name)) {
    throw new Error('Invalid backup filename');
  }
  const fullPath = path.resolve(BACKUP_DIR, name);
  if (!fullPath.startsWith(BACKUP_DIR + path.sep)) {
    throw new Error('Invalid backup path');
  }
  return fullPath;
};

/**
 * Lists all valid SQLite backups sorted newest-first along with live DB size.
 */
export const listBackups = async () => {
  await ensureBackupDir();

  let dbSizeBytes = 0;
  try {
    const dbStat = await fsp.stat(DB_FILE_PATH);
    dbSizeBytes = dbStat.size;
  } catch {}

  const entries = await fsp.readdir(BACKUP_DIR);
  const backups = [];

  for (const name of entries) {
    if (!SAFE_BACKUP_NAME_RE.test(name)) continue;
    try {
      const fullPath = path.join(BACKUP_DIR, name);
      const stat = await fsp.stat(fullPath);
      const kind = name.endsWith('_auto.sqlite') ? 'auto' : 'manual';
      backups.push({
        filename: name,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
        kind,
      });
    } catch {}
  }

  backups.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return {
    dbSizeBytes,
    maxRetained: MAX_BACKUPS,
    backups,
  };
};

/**
 * Prunes oldest backups beyond MAX_BACKUPS.
 */
const pruneOldBackups = async () => {
  const { backups } = await listBackups();
  if (backups.length <= MAX_BACKUPS) return;
  const toRemove = backups.slice(MAX_BACKUPS);
  for (const b of toRemove) {
    try {
      await fsp.unlink(path.join(BACKUP_DIR, b.filename));
    } catch (err) {
      console.warn(`[Backup] Failed to prune old backup ${b.filename}:`, err.message);
    }
  }
};

/**
 * Creates a crash-safe online SQLite backup using better-sqlite3's native db.backup().
 */
export const createBackup = async (kind = 'manual') => {
  const safeKind = kind === 'auto' ? 'auto' : 'manual';

  if (backupInFlight) {
    return backupInFlight;
  }

  backupInFlight = (async () => {
    try {
      await ensureBackupDir();
      const filename = `database_${formatTimestamp()}_${safeKind}.sqlite`;
      const destPath = path.join(BACKUP_DIR, filename);

      await db.backup(destPath);
      const stat = await fsp.stat(destPath);
      await pruneOldBackups();

      console.log(`[Backup] Created ${safeKind} snapshot: ${filename} (${(stat.size / 1024 / 1024).toFixed(2)} MB)`);
      return {
        filename,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
        kind: safeKind,
      };
    } finally {
      backupInFlight = null;
    }
  })();

  return backupInFlight;
};

/**
 * Deletes a single validated backup file.
 */
export const deleteBackup = async (filename) => {
  const fullPath = resolveSafeBackupPath(filename);
  if (!fs.existsSync(fullPath)) {
    const err = new Error('Backup file not found');
    err.status = 404;
    throw err;
  }
  await fsp.unlink(fullPath);
  return { deleted: filename };
};

/**
 * Ensures at least one backup exists for today's date (YYYY-MM-DD).
 */
export const ensureDailyBackup = async () => {
  try {
    const todayPrefix = `database_${getTodayDateKey()}_`;
    const { backups } = await listBackups();
    const hasToday = backups.some((b) => b.filename.startsWith(todayPrefix));
    if (!hasToday) {
      await createBackup('auto');
    }
  } catch (err) {
    console.warn('[Backup] Daily automatic backup failed:', err.message);
  }
};

/**
 * Runs an initial non-blocking daily backup check shortly after boot,
 * then checks every 6 hours while the server stays running.
 */
export const scheduleDailyBackups = () => {
  const initialTimer = setTimeout(() => {
    ensureDailyBackup();
  }, 4000);
  if (typeof initialTimer.unref === 'function') initialTimer.unref();

  const interval = setInterval(() => {
    ensureDailyBackup();
  }, 6 * 60 * 60 * 1000);
  if (typeof interval.unref === 'function') interval.unref();
};
