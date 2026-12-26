import { acceptNewSettings, acceptNewWithConfig } from '../domain/forward-compat';
import type { Repositories } from '../domain/repositories';

/** The mapping only changes names inside the value, so its type stays the same. */
const settings = <T>(v: T): T => acceptNewSettings(v) as T;
const withConfig = <T>(v: T): T => acceptNewWithConfig(v) as T;

/**
 * Reads return stored rows without validating them, so rows written by the next version are mapped
 * back to the current names here (see domain/forward-compat.ts). Nothing is rewritten in place.
 */
export function acceptNewNamesOnRead<R extends Repositories>(repos: R): R {
  return {
    ...repos,
    settings: { ...repos.settings, get: async () => settings(await repos.settings.get()) },
    activeSession: {
      ...repos.activeSession,
      get: async () => withConfig(await repos.activeSession.get()),
    },
    sessionLogs: {
      ...repos.sessionLogs,
      list: async () => (await repos.sessionLogs.list()).map(withConfig),
      get: async (id: string) => withConfig(await repos.sessionLogs.get(id)),
    },
    exportAll: async () => {
      const b = await repos.exportAll();
      return { ...b, sessionLogs: b.sessionLogs.map(withConfig), settings: settings(b.settings) };
    },
  };
}
