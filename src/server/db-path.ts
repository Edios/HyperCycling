import { existsSync } from 'node:fs';
import path from 'node:path';

/**
 * The database file when DB_PATH is not set. An installation from before the rebrand has its data
 * in `spinning-tutor.db`; that file stays in use rather than being moved (it may be open or have
 * WAL files beside it).
 */
export function defaultDbPath(dataDir: string): string {
  const current = path.join(dataDir, 'hypercycling.db');
  const legacy = path.join(dataDir, 'spinning-tutor.db');
  return !existsSync(current) && existsSync(legacy) ? legacy : current;
}
