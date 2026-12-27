import { z } from 'zod';

export interface Player {
  id: string;
  name: string;
  ftp: number;
  isMe?: boolean;
  /**
   * The FTP was never asked for (added on a bike without watts) and is only a placeholder: no ride
   * may set targets by it without saying so. Any FTP the rider gives removes the mark.
   */
  ftpGuess?: boolean;
  /** Maximum heart rate in bpm; optional, enables personal bpm bands. */
  hrMax?: number;
  /** Body weight in kg; optional, shown as W/kg in the Profile. */
  weightKg?: number;
}

export const playerSchema: z.ZodType<Player> = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(24),
  ftp: z.number().int().min(50).max(600),
  isMe: z.boolean().optional(),
  ftpGuess: z.boolean().optional(),
  hrMax: z.number().int().min(100).max(230).optional(),
  weightKg: z.number().min(30).max(250).optional(),
}) as unknown as z.ZodType<Player>; // optional-field inference caveat (exactOptionalPropertyTypes)

/** The rider with an FTP they gave: no longer a placeholder. */
export function withRealFtp(player: Player, ftp: number): Player {
  const next: Player = { ...player, ftp };
  delete next.ftpGuess;
  return next;
}

/** The FTP a rider gave; undefined for a placeholder, which no form may offer as their answer. */
export function givenFtp(player: Player | undefined): number | undefined {
  return player === undefined || player.ftpGuess ? undefined : player.ftp;
}

/** True when no more than one player is marked `isMe`. */
export function atMostOneMe(players: readonly Player[]): boolean {
  return players.filter((p) => p.isMe).length <= 1;
}

/** Validates a list of players: every item valid and at most one `isMe`. */
export function validatePlayers(
  list: unknown,
): { ok: true; players: Player[] } | { ok: false; details: string } {
  const r = z.array(playerSchema).safeParse(list);
  if (!r.success) return { ok: false, details: formatIssue(r.error) };
  if (!atMostOneMe(r.data)) {
    return { ok: false, details: 'at most one player can be marked isMe' };
  }
  return { ok: true, players: r.data };
}

function formatIssue(err: z.ZodError): string {
  const i = err.issues[0];
  return i ? `${i.path.join('.')}: ${i.message}` : 'invalid';
}
