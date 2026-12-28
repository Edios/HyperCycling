import type { SpotifySettings } from '../../../domain/settings';
import { refreshTokens, type TokenSet } from './auth';
import { resolveClientId } from './client-id';
import { SpotifyError } from './errors';

export const SPOTIFY_API = 'https://api.spotify.com';
/** An access token this close to expiry is refreshed before use. */
export const EXPIRY_SKEW_MS = 60_000;

/** Where the tokens live. The app backs it with `settings.spotify`; tests use a plain object. */
export interface SpotifyStore {
  read(): SpotifySettings | undefined;
  write(next: SpotifySettings): Promise<void>;
}

export interface ClientOptions {
  store: SpotifyStore;
  fetch?: typeof fetch;
  now?: () => number;
}

export interface RequestOptions {
  query?: Record<string, string | number | undefined>;
  body?: unknown;
}

export interface SpotifyClient {
  /** Calls the Web API with a valid bearer token; resolves to the JSON body (undefined for 204). */
  request(method: string, path: string, options?: RequestOptions): Promise<unknown>;
  /** Makes sure a usable access token exists, refreshing it when it is about to expire. */
  ensureToken(): Promise<void>;
  /** True when tokens are stored (they may still need a refresh). */
  hasCredentials(): boolean;
  /** Forgets the tokens but keeps the client id and device choice. */
  clearCredentials(): Promise<void>;
}

export function hasCredentials(cfg: SpotifySettings | undefined): boolean {
  return Boolean(cfg && (cfg.refreshToken || cfg.accessToken));
}

/** Persists a fresh token set into the config, keeping the old refresh token when none is sent. */
export function withTokens(cfg: SpotifySettings, tokens: TokenSet): SpotifySettings {
  const refreshToken = tokens.refreshToken ?? cfg.refreshToken;
  return {
    ...cfg,
    accessToken: tokens.accessToken,
    ...(refreshToken ? { refreshToken } : {}),
    expiresAt: tokens.expiresAt,
  };
}

function parseJson(res: Response): Promise<unknown> {
  return res.json().catch(() => undefined);
}

function reasonOf(body: unknown): { reason: string; message: string } {
  const err = (body as { error?: { reason?: unknown; message?: unknown } } | undefined)?.error;
  return {
    reason: typeof err?.reason === 'string' ? err.reason : '',
    message: typeof err?.message === 'string' ? err.message : '',
  };
}

function toError(res: Response, body: unknown, path: string): SpotifyError {
  const status = res.status;
  const { reason, message } = reasonOf(body);
  if (status === 403) {
    if (/restriction/i.test(message)) return new SpotifyError('restrictionViolated', { status });
    const premium = reason === 'PREMIUM_REQUIRED' || /premium/i.test(message);
    return new SpotifyError(premium ? 'premiumRequired' : 'forbidden', { status });
  }
  if (status === 404 && path.startsWith('/v1/me/player')) {
    return new SpotifyError('noActiveDevice', { status });
  }
  if (status === 429) {
    const retry = Number(res.headers.get('Retry-After'));
    return new SpotifyError('rateLimited', {
      status,
      ...(Number.isFinite(retry) && retry > 0 ? { retryAfterSec: retry } : {}),
    });
  }
  return new SpotifyError('http', { status });
}

interface ConnectionState {
  generation: number;
  refresh?: { clientId: string; refreshToken: string; result: Promise<string> };
  saving?: Promise<void>;
  clearing?: Promise<void>;
}

// Clients sharing a store also share refreshes and Disconnect invalidation.
const connections = new WeakMap<SpotifyStore, ConnectionState>();

function connectionState(store: SpotifyStore): ConnectionState {
  let state = connections.get(store);
  if (!state) {
    state = { generation: 0 };
    connections.set(store, state);
  }
  return state;
}

export function spotifyConnectionGeneration(store: SpotifyStore): number {
  return connectionState(store).generation;
}

export function createSpotifyClient(options: ClientOptions): SpotifyClient {
  const { store } = options;
  const state = connectionState(store);
  const doFetch = options.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const now = options.now ?? Date.now;

  const isFresh = (cfg: SpotifySettings): boolean =>
    Boolean(cfg.accessToken) &&
    cfg.expiresAt !== undefined &&
    cfg.expiresAt - now() > EXPIRY_SKEW_MS;

  function assertConnected(generation: number): void {
    if (generation !== state.generation || state.clearing) {
      throw new SpotifyError('notAuthorized');
    }
  }

  async function refresh(cfg: SpotifySettings, generation: number): Promise<string> {
    assertConnected(generation);
    const { refreshToken } = cfg;
    if (!refreshToken) throw new SpotifyError('notAuthorized');
    const clientId = resolveClientId(cfg.clientId);
    const running = state.refresh;
    if (running?.refreshToken === refreshToken && running.clientId === clientId) {
      return running.result;
    }
    const currentGrant = () => {
      const latest = store.read();
      return latest?.refreshToken === refreshToken && resolveClientId(latest.clientId) === clientId
        ? latest
        : undefined;
    };
    const started = (async () => {
      let tokens: TokenSet;
      try {
        tokens = await refreshTokens({ refreshToken, clientId }, { fetch: doFetch, now });
      } catch (err) {
        // Only a rejected grant means the refresh token is dead. Rate limits, outages and
        // network errors keep the credentials so the next attempt can still succeed.
        assertConnected(generation);
        if (err instanceof SpotifyError && err.code === 'notAuthorized' && currentGrant()) {
          await clearCredentials(currentGrant); // show "disconnected" instead of failing forever
        }
        throw err;
      }
      while (state.saving) await state.saving;
      assertConnected(generation);
      const latest = currentGrant();
      if (!latest) throw new SpotifyError('notAuthorized');
      const next = withTokens(latest, tokens);
      const saving = (async () => store.write(next))()
        .catch(() => {
          // The token still works in memory for this page; only persistence failed.
          console.warn('Saving Spotify credentials failed');
        })
        .finally(() => {
          delete state.saving;
        });
      state.saving = saving;
      await saving;
      assertConnected(generation);
      const saved = store.read();
      if (
        !saved ||
        saved.refreshToken !== next.refreshToken ||
        resolveClientId(saved.clientId) !== clientId
      ) {
        if (!currentGrant()) throw new SpotifyError('notAuthorized');
      }
      return tokens.accessToken;
    })().finally(() => {
      if (state.refresh?.result === started) delete state.refresh;
    });
    state.refresh = { clientId, refreshToken, result: started };
    return started;
  }

  function clearCredentials(read = () => store.read()): Promise<void> {
    if (state.clearing) return state.clearing;
    state.generation++;
    delete state.refresh;
    // If a refresh already started persisting, ensure the clear is the last write.
    state.clearing = Promise.resolve()
      .then(async () => {
        await state.saving;
        const cfg = read();
        if (!cfg) return;
        const cleared = { ...cfg };
        delete cleared.accessToken;
        delete cleared.refreshToken;
        delete cleared.expiresAt;
        try {
          await store.write(cleared);
        } catch {
          console.warn('Clearing Spotify credentials failed');
        }
      })
      .finally(() => {
        delete state.clearing;
      });
    return state.clearing;
  }

  async function currentToken(generation: number): Promise<{ token: string; refreshed: boolean }> {
    assertConnected(generation);
    const cfg = store.read();
    if (!cfg || !hasCredentials(cfg)) throw new SpotifyError('notAuthorized');
    if (isFresh(cfg) && cfg.accessToken) return { token: cfg.accessToken, refreshed: false };
    return { token: await refresh(cfg, generation), refreshed: true };
  }

  async function send(
    token: string,
    method: string,
    path: string,
    opts: RequestOptions,
  ): Promise<Response> {
    const url = new URL(path, SPOTIFY_API);
    for (const [k, v] of Object.entries(opts.query ?? {})) {
      if (v !== undefined) url.searchParams.set(k, String(v));
    }
    const hasBody = opts.body !== undefined;
    try {
      return await doFetch(url.toString(), {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(hasBody ? { body: JSON.stringify(opts.body) } : {}),
      });
    } catch {
      throw new SpotifyError('network');
    }
  }

  return {
    async request(method, path, opts = {}) {
      const generation = state.generation;
      const first = await currentToken(generation);
      assertConnected(generation);
      let res = await send(first.token, method, path, opts);
      if (res.status === 401) {
        // Exactly one refresh attempt per request; a token refreshed a moment ago is not retried.
        if (first.refreshed) throw new SpotifyError('notAuthorized', { status: 401 });
        const cfg = store.read();
        if (!cfg) throw new SpotifyError('notAuthorized', { status: 401 });
        const token = await refresh(cfg, generation);
        assertConnected(generation);
        res = await send(token, method, path, opts);
        if (res.status === 401) throw new SpotifyError('notAuthorized', { status: 401 });
      }
      const body = res.status === 204 ? undefined : await parseJson(res);
      if (!res.ok) throw toError(res, body, path);
      return body;
    },
    async ensureToken() {
      const generation = state.generation;
      await currentToken(generation);
      assertConnected(generation);
    },
    hasCredentials() {
      return !state.clearing && hasCredentials(store.read());
    },
    clearCredentials: () => clearCredentials(),
  };
}
