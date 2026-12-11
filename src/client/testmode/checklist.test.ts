import { describe, expect, it } from 'vitest';
import {
  localStamp,
  nextVerdict,
  parseResults,
  resultOf,
  tally,
  toMarkdown,
  withCheck,
  withNote,
  type MarkdownText,
} from './checklist';
import { ALL_CHECKS, SCENARIOS } from './scenarios';

const NOW = new Date('2026-12-11T10:00:00Z');

const TEXT: MarkdownText = {
  title: 'Test',
  meta: 'meta line',
  scenarioTitle: (id) => `Scenario ${id}`,
  check: (id, c) => `${id} ${c}`,
  noteLabel: 'Note',
  notChecked: 'not checked',
};

describe('checklist', () => {
  it('stamps the export in local time', () => {
    expect(localStamp(new Date(2026, 11, 11, 18, 5))).toBe('2026-12-11 18:05');
  });

  it('cycles a check: none, works, does not work, none', () => {
    expect(nextVerdict(undefined)).toBe('ok');
    expect(nextVerdict('ok')).toBe('fail');
    expect(nextVerdict('fail')).toBeUndefined();
  });

  it('records checks and notes per scenario and counts them', () => {
    let r = withCheck({}, 'smartErg', 'c1', 'ok', NOW);
    r = withCheck(r, 'smartErg', 'common.start', 'fail', NOW);
    r = withNote(r, 'smartErg', 'ERG lost after pause', NOW);
    const erg = resultOf(r, 'smartErg');
    expect(tally(erg)).toEqual({ done: 2, failed: 1, total: ALL_CHECKS.length });
    expect(erg.note).toBe('ERG lost after pause');
    expect(erg.updatedAt).toBe(NOW.toISOString());
    expect(tally(resultOf(r, 'youtube')).done).toBe(0);
    r = withCheck(r, 'smartErg', 'c1', undefined, NOW);
    expect(resultOf(r, 'smartErg').checks.c1).toBeUndefined();
  });

  it('survives a round trip through storage and drops what it does not know', () => {
    const r = withNote(withCheck({}, 'youtube', 'c2', 'ok', NOW), 'youtube', 'fine', NOW);
    expect(parseResults(JSON.stringify(r))).toEqual(r);
    const junk = JSON.stringify({
      youtube: { checks: { c2: 'maybe', zz: 'ok' }, note: 3 },
      nope: {},
    });
    expect(parseResults(junk)).toEqual({ youtube: { checks: {}, note: '' } });
    expect(parseResults('not json')).toEqual({});
    expect(parseResults(null)).toEqual({});
  });

  it('exports every scenario and check as Markdown', () => {
    let r = withCheck({}, 'roomSoloPhone', 'c1', 'ok', NOW);
    r = withCheck(r, 'roomSoloPhone', 'c2', 'fail', NOW);
    r = withNote(r, 'roomSoloPhone', 'line one\nline two', NOW);
    const md = toMarkdown(r, TEXT);
    expect(md.startsWith('# Test\n\nmeta line\n')).toBe(true);
    for (const s of SCENARIOS) expect(md).toContain(`## Scenario ${s.id}`);
    expect(md).toContain('- ✓ roomSoloPhone c1\n');
    expect(md).toContain('- ✗ roomSoloPhone c2\n');
    expect(md).toContain('- – roomSoloPhone c3 (not checked)');
    expect(md).toContain('**Note:** line one line two');
  });
});
