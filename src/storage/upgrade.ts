import type { ExportBundle } from '../domain/export-bundle';
import { upgradeSettings, upgradeWithConfig } from '../domain/legacy';
import type { Repositories } from '../domain/repositories';
import type { ActiveSession, SessionLog } from '../domain/session-log';
import type { Settings } from '../domain/settings';

const settings = (v: Settings): Settings => upgradeSettings(v) as Settings;
const log = (v: SessionLog): SessionLog => upgradeWithConfig(v) as SessionLog;
const session = (v: ActiveSession): ActiveSession => upgradeWithConfig(v) as ActiveSession;

const orUndefined = <T>(v: T | undefined, upgrade: (v: T) => T): T | undefined =>
  v === undefined ? undefined : upgrade(v);

/**
 * Reads return stored rows as they were written, so rows from before a rename are upgraded here.
 * Nothing is rewritten in place: a row gets the new names when it is next saved.
 */
export function upgradeOnRead<R extends Repositories>(repos: R): R {
  return {
    ...repos,
    settings: {
      ...repos.settings,
      get: async () => orUndefined(await repos.settings.get(), settings),
    },
    activeSession: {
      ...repos.activeSession,
      get: async () => orUndefined(await repos.activeSession.get(), session),
    },
    sessionLogs: {
      ...repos.sessionLogs,
      list: async () => (await repos.sessionLogs.list()).map(log),
      get: async (id: string) => orUndefined(await repos.sessionLogs.get(id), log),
    },
    async exportAll(): Promise<ExportBundle> {
      const b = await repos.exportAll();
      return {
        ...b,
        sessionLogs: b.sessionLogs.map(log),
        settings: b.settings ? settings(b.settings) : null,
      };
    },
  };
}
