import type { FastifyInstance, FastifyReply } from 'fastify';
import type { z } from 'zod';
import { parseExportBundleObject, stripSecrets } from '../../domain/export-bundle';
import type { CollectionRepo, Repositories, SingletonRepo } from '../../domain/repositories';
import { backupDb } from '../backup';
import { schemas } from '../../storage/validation';

/** Recorded rides take most of a backup, some 40 kB an hour: this is over a thousand hours. */
const IMPORT_BODY_LIMIT = 64 * 1024 * 1024;
const MAX_ID_LENGTH = 200;

export interface DataRoutesOptions {
  /** Where to snapshot the database before an import. Omit to skip (in-memory databases). */
  backup?: { db: { backup(toPath: string): Promise<unknown> }; dir: string } | undefined;
  now?: () => Date;
}

/** URL collection name -> repository key. */
const COLLECTIONS = {
  workouts: 'workouts',
  players: 'players',
  'plan-progress': 'planProgress',
  'session-logs': 'sessionLogs',
  rides: 'rides',
  'soundtrack-plans': 'soundtrackPlans',
  'own-tracks': 'ownTracks',
  'song-feedback': 'songFeedback',
} as const;
type UrlCollection = keyof typeof COLLECTIONS;

const SINGLETONS = { settings: 'settings', 'active-session': 'activeSession' } as const;

function fail(reply: FastifyReply, status: number, error: string, details?: string): FastifyReply {
  return reply.code(status).send(details === undefined ? { error } : { error, details });
}

const idTooLong = (id: string): boolean => id.length > MAX_ID_LENGTH;

function issueText(error: z.ZodError): string {
  const i = error.issues[0];
  return i ? `${i.path.join('.')}: ${i.message}` : 'invalid';
}

export function registerDataRoutes(
  app: FastifyInstance,
  repos: Repositories,
  options: DataRoutesOptions = {},
): void {
  for (const [url, key] of Object.entries(SINGLETONS) as [
    keyof typeof SINGLETONS,
    (typeof SINGLETONS)[keyof typeof SINGLETONS],
  ][]) {
    const repo = repos[key] as SingletonRepo<unknown>;
    const schema = schemas[key];
    app.get(`/api/${url}`, async (_req, reply) => {
      const v = await repo.get();
      return v === undefined ? reply.code(204).send() : v;
    });
    app.put(`/api/${url}`, async (req, reply) => {
      const r = schema.safeParse(req.body);
      if (!r.success) return fail(reply, 400, `Invalid ${url}`, issueText(r.error));
      await repo.put(r.data as never);
      return reply.code(204).send();
    });
    app.delete(`/api/${url}`, async (_req, reply) => {
      await repo.clear();
      return reply.code(204).send();
    });
  }

  // Tokens must never leave in a file the user may share; /api/settings keeps them for the client.
  app.get('/api/export', async () => stripSecrets(await repos.exportAll()));

  app.post('/api/import', { bodyLimit: IMPORT_BODY_LIMIT }, async (req, reply) => {
    // Objects only: the body was parsed as application/json, never re-parse a string here.
    const parsed = parseExportBundleObject(req.body);
    if (!parsed.ok) return fail(reply, 400, parsed.reason, parsed.details);
    if (options.backup) {
      try {
        await backupDb(
          options.backup.db,
          options.backup.dir,
          (options.now ?? (() => new Date()))(),
          (err) => req.log.warn(err),
        );
      } catch (err) {
        req.log.error(err);
        return fail(reply, 500, 'Backup failed, nothing was imported');
      }
    }
    await repos.replaceAll(parsed.bundle);
    return reply.code(204).send();
  });

  const lookup = (name: string): UrlCollection | undefined =>
    Object.hasOwn(COLLECTIONS, name) ? (name as UrlCollection) : undefined;
  const repoFor = (c: UrlCollection): CollectionRepo<{ id: string }> =>
    repos[COLLECTIONS[c]] as CollectionRepo<{ id: string }>;

  app.get<{ Params: { collection: string } }>('/api/:collection', async (req, reply) => {
    const c = lookup(req.params.collection);
    if (!c) return fail(reply, 404, 'Not found');
    return repoFor(c).list();
  });

  app.get<{ Params: { collection: string; id: string } }>(
    '/api/:collection/:id',
    async (req, reply) => {
      const c = lookup(req.params.collection);
      if (!c) return fail(reply, 404, 'Not found');
      if (idTooLong(req.params.id)) return fail(reply, 400, 'Invalid id');
      const item = await repoFor(c).get(req.params.id);
      if (item !== undefined) return item;
      // No saved music plan is the normal state of most workouts, asked about on every ride setup:
      // answered like an empty singleton (204), not with a 404 the browser logs as an error.
      if (c === 'soundtrack-plans') return reply.code(204).send();
      return fail(reply, 404, 'Not found');
    },
  );

  app.put<{ Params: { collection: string; id: string } }>(
    '/api/:collection/:id',
    async (req, reply) => {
      const c = lookup(req.params.collection);
      if (!c) return fail(reply, 404, 'Not found');
      if (idTooLong(req.params.id)) return fail(reply, 400, 'Invalid id');
      const r = schemas[COLLECTIONS[c]].safeParse(req.body);
      if (!r.success) return fail(reply, 400, `Invalid ${c} item`, issueText(r.error));
      const item = r.data as { id: string };
      if (item.id !== req.params.id) return fail(reply, 400, 'Body id does not match URL id');
      await repoFor(c).put(item);
      return reply.code(204).send();
    },
  );

  app.delete<{ Params: { collection: string; id: string } }>(
    '/api/:collection/:id',
    async (req, reply) => {
      const c = lookup(req.params.collection);
      if (!c) return fail(reply, 404, 'Not found');
      if (idTooLong(req.params.id)) return fail(reply, 400, 'Invalid id');
      await repoFor(c).remove(req.params.id);
      return reply.code(204).send();
    },
  );
}
