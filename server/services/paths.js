import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Root directory for persistent data (db.json + uploaded PDFs).
 * Override with SUPERSHELF_DATA_DIR so tests and alternate deployments
 * never touch the live database.
 */
export const DATA_DIR = process.env.SUPERSHELF_DATA_DIR
  ? path.resolve(process.env.SUPERSHELF_DATA_DIR)
  : path.join(__dirname, '..', 'data');

export const DB_PATH = path.join(DATA_DIR, 'db.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
