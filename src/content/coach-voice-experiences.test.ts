import { describe, expect, it } from 'vitest';
import { builtinExperiences, getWorkout } from '../client/data/builtin';
import { directorPlanFor } from '../client/data/director';
import manifest from '../client/voice/manifest.json';
import { buildVoicePlan, type VoiceLineId } from '../domain/coach-voice';
import { flattenWorkout } from '../domain/segments';

/** What a line asks for, and the director's words that would say the opposite at that moment. */
const OPPOSITE: [RegExp, RegExp][] = [
  [/^(pre-add|pre-attack|attack|add)/, /easier|ease off|recover|release|slow down/i],
  [/^(pre-ease|ease|recover|push-1)/, /harder|add |sprint:|ready to stand/i],
  [/^(pre-stand|stand)/, /\bsit\b/i],
  [/^(pre-sit|sit)/, /\bstand\b/i],
  [/^(pre-cad-up|cad-up)/, /slower/i],
  [/^(pre-cad-down|cad-down)/, /faster|sprint:/i],
];

describe('the coach voice in Experience rides', () => {
  for (const exp of builtinExperiences) {
    for (const knob of [true, false]) {
      it(`${exp.id}, ${knob ? 'knob' : 'trainer'}: speaks to the end and agrees with the texts`, () => {
        const workout = getWorkout(exp.workoutRef.id)!;
        const segments = flattenWorkout(workout, undefined, knob ? 'knob' : 'smart');
        const plan = buildVoicePlan(segments, {
          seconds: manifest.seconds['en-f'],
          level: 'commands',
          knob,
          silenceLastSec: workout.silenceLastSec ?? 0,
        });
        const last = segments[segments.length - 1]!;
        const total = last.startSec + last.durationSec;
        for (const part of [0, 1, 2, 3]) {
          const lines = plan.filter(
            (l) => l.atSec >= (total * part) / 4 && l.atSec < (total * (part + 1)) / 4,
          );
          expect(lines.length, `quarter ${part + 1}`).toBeGreaterThan(0);
        }

        // The director's texts are shown up to 8 s; the voice speaks of the same change.
        const texts = directorPlanFor(exp.id, workout, segments)?.cues ?? [];
        const clashes = plan.flatMap((l) => {
          const change = segments.find((s) => s.startSec > l.atSec + 0.5)?.startSec ?? total;
          const until = /^pre-|^push-1/.test(l.id) ? change : l.atSec + 8;
          const against = OPPOSITE.find(([ids]) => ids.test(l.id as VoiceLineId))?.[1];
          return texts
            .filter((c) => c.atSec > l.atSec - 8 && c.atSec < until && against?.test(c.text.en))
            .map((c) => `${l.atSec} ${l.id} / ${c.atSec} ${c.text.en}`);
        });
        expect(clashes).toEqual([]);
      });
    }
  }
});
