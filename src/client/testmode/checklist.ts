/**
 * The tester's checklist: per scenario, each check passed (✓), failed (✗) or not looked at yet,
 * plus a note. Kept in the demo profile's storage and exported as Markdown for the review.
 */
import { create } from 'zustand';
import { ALL_CHECKS, SCENARIOS, type CheckId, type ScenarioId } from './scenarios';

export type Verdict = 'ok' | 'fail';

export interface ScenarioResult {
  checks: Partial<Record<CheckId, Verdict>>;
  note: string;
  /** ISO time of the last change. */
  updatedAt?: string;
}

export type Results = Partial<Record<ScenarioId, ScenarioResult>>;

export const CHECKLIST_KEY = 'hypercycling.test.checklist';

const EMPTY: ScenarioResult = { checks: {}, note: '' };

export function resultOf(results: Results, id: ScenarioId): ScenarioResult {
  return results[id] ?? EMPTY;
}

/** Reads stored results; anything unreadable starts empty. */
export function parseResults(raw: string | null): Results {
  if (!raw) return {};
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return {};
    const out: Results = {};
    for (const s of SCENARIOS) {
      const r = (data as Record<string, unknown>)[s.id];
      if (typeof r !== 'object' || r === null) continue;
      const { checks, note, updatedAt } = r as Record<string, unknown>;
      const kept: Partial<Record<CheckId, Verdict>> = {};
      if (typeof checks === 'object' && checks !== null) {
        for (const c of ALL_CHECKS) {
          const v = (checks as Record<string, unknown>)[c];
          if (v === 'ok' || v === 'fail') kept[c] = v;
        }
      }
      out[s.id] = {
        checks: kept,
        note: typeof note === 'string' ? note : '',
        ...(typeof updatedAt === 'string' ? { updatedAt } : {}),
      };
    }
    return out;
  } catch {
    return {};
  }
}

/** Cycles a check: not looked at → ✓ → ✗ → not looked at. */
export function nextVerdict(v: Verdict | undefined): Verdict | undefined {
  return v === undefined ? 'ok' : v === 'ok' ? 'fail' : undefined;
}

export function withCheck(
  results: Results,
  id: ScenarioId,
  check: CheckId,
  verdict: Verdict | undefined,
  now: Date,
): Results {
  const cur = resultOf(results, id);
  const checks = { ...cur.checks };
  if (verdict) checks[check] = verdict;
  else delete checks[check];
  return { ...results, [id]: { ...cur, checks, updatedAt: now.toISOString() } };
}

export function withNote(results: Results, id: ScenarioId, note: string, now: Date): Results {
  const cur = resultOf(results, id);
  return { ...results, [id]: { ...cur, note, updatedAt: now.toISOString() } };
}

/** How many checks of a scenario were looked at and how many failed. */
export function tally(r: ScenarioResult): { done: number; failed: number; total: number } {
  const values = ALL_CHECKS.map((c) => r.checks[c]);
  return {
    done: values.filter((v) => v !== undefined).length,
    failed: values.filter((v) => v === 'fail').length,
    total: ALL_CHECKS.length,
  };
}

export interface MarkdownText {
  title: string;
  /** Line under the title (date, version, speed), already filled in. */
  meta: string;
  scenarioTitle(id: ScenarioId): string;
  check(id: ScenarioId, check: CheckId): string;
  noteLabel: string;
  notChecked: string;
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** "2026-12-11 18:00" in the device's own time zone (the export's date line and file name). */
export function localStamp(d: Date): string {
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return `${day} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const MARK: Record<Verdict, string> = { ok: '✓', fail: '✗' };

/** The checklist as Markdown, one section per scenario, ready to paste into a review note. */
export function toMarkdown(results: Results, text: MarkdownText): string {
  const lines = [`# ${text.title}`, '', text.meta, ''];
  for (const s of SCENARIOS) {
    const r = resultOf(results, s.id);
    lines.push(`## ${text.scenarioTitle(s.id)}`, '');
    for (const c of ALL_CHECKS) {
      const v = r.checks[c];
      lines.push(
        `- ${v ? MARK[v] : '–'} ${text.check(s.id, c)}${v ? '' : ` (${text.notChecked})`}`,
      );
    }
    const note = r.note.trim();
    if (note) lines.push('', `**${text.noteLabel}:** ${note.replace(/\s*\n\s*/g, ' ')}`);
    lines.push('');
  }
  return lines.join('\n');
}

function storage(): Storage | undefined {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
}

export const useChecklist = create<{ results: Results }>(() => ({
  results: parseResults(storage()?.getItem(CHECKLIST_KEY) ?? null),
}));

export function saveResults(results: Results): void {
  useChecklist.setState({ results });
  try {
    storage()?.setItem(CHECKLIST_KEY, JSON.stringify(results));
  } catch {
    // kept for this visit only
  }
}
