import { existsSync } from 'node:fs';
import path from 'node:path';

/**
 * The database file when DB_PATH is not set. The next version creates new databases as
 * `hypercycling.db`; when that file exists it holds the rider's data, so a rollback opens it too.
 */
export function defaultDbPath(dataDir: string): string {
  const next = path.join(dataDir, 'hypercycling.db');
  return existsSync(next) ? next : path.join(dataDir, 'spinning-tutor.db');
}
