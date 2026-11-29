import { describe, expect, it } from 'vitest';
import {
  defaultLayout,
  layoutChoices,
  layoutKindOf,
  nextLayout,
  plainTilesOf,
  storedHud,
  supportsRiders,
} from './overlay-layouts';

describe('HUD v3 layouts', () => {
  it('opens each background with its default (Basic Classic, World Cockpit, YouTube Column)', () => {
    expect(defaultLayout('basic')).toBe('classic');
    expect(defaultLayout('hyperride')).toBe('cockpit');
    expect(defaultLayout('youtube')).toBe('column');
    // An Experience is Cockpit whatever its background (Lite runs it on Basic).
    expect(defaultLayout('basic', true)).toBe('cockpit');
    expect(defaultLayout('youtube', true)).toBe('cockpit');
  });

  it('offers Classic, Cockpit and Column everywhere (Focus is a mode since R10); H cycles them', () => {
    for (const bg of ['basic', 'hyperride', 'youtube'] as const) {
      expect(layoutChoices(bg)).toEqual(['classic', 'cockpit', 'column']);
      expect(layoutChoices(bg, true)).toEqual(['classic', 'cockpit', 'column']);
    }
    expect(nextLayout('classic', 'basic')).toBe('cockpit');
    expect(nextLayout('column', 'basic')).toBe('classic');
    // The old Focus layout is not in the list any more.
    expect(nextLayout('focus', 'basic')).toBe('classic');
    // A retired layout is not in the list: H moves on to the first one.
    expect(nextLayout('immersive', 'hyperride')).toBe('classic');
  });

  it('reads a stored layout: kept when offered, the background default when retired', () => {
    expect(layoutKindOf('solo', 'basic')).toBe('classic');
    expect(layoutKindOf('players', 'basic')).toBe('classic');
    expect(layoutKindOf('classic', 'hyperride')).toBe('classic');
    expect(layoutKindOf('column', 'hyperride')).toBe('column');
    expect(layoutKindOf('focus', 'youtube')).toBe('column'); // Focus is a setting since R10
    expect(layoutKindOf('immersive', 'basic')).toBe('classic');
    expect(layoutKindOf('immersive', 'hyperride')).toBe('cockpit');
    expect(layoutKindOf('tunnelTime', 'youtube')).toBe('column');
    // Solo is an untouched default off Basic and in an Experience: the background decides.
    expect(layoutKindOf('solo', 'hyperride')).toBe('cockpit');
    expect(layoutKindOf('solo', 'basic', true)).toBe('cockpit');
  });

  it('stores Classic as solo / players on Basic only; elsewhere as classic', () => {
    expect(storedHud('classic', false)).toBe('solo');
    expect(storedHud('classic', true)).toBe('players');
    expect(storedHud('classic', true, false)).toBe('classic');
    expect(storedHud('cockpit', true, false)).toBe('cockpit');
    expect(plainTilesOf('basic')).toBe(true);
    expect(plainTilesOf('basic', true)).toBe(false);
    expect(plainTilesOf('hyperride')).toBe(false);
    // What is stored reads back as the same layout.
    for (const bg of ['basic', 'hyperride', 'youtube'] as const) {
      for (const kind of ['classic', 'cockpit', 'column'] as const) {
        expect(layoutKindOf(storedHud(kind, true, plainTilesOf(bg)), bg)).toBe(kind);
      }
    }
  });

  it('has room for the riders in every offered layout', () => {
    for (const kind of layoutChoices()) expect(supportsRiders(kind)).toBe(true);
  });
});
