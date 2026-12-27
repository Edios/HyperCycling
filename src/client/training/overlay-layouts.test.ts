import { describe, expect, it } from 'vitest';
import {
  defaultLayout,
  pickedLayout,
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
    expect(defaultLayout('world', false, false, 'portrait')).toBe('focus');
    // An Experience sideways: Cockpit in the new HUD only; the old one has no room for a trainer there.
    expect(defaultLayout('basic', true, false, 'landscape', true)).toBe('cockpit');
    expect(defaultLayout('world', true, false, 'landscape', true)).toBe('cockpit');
    expect(defaultLayout('world', true, false, 'landscape')).toBe('column');
    expect(defaultLayout('world', false, false, 'landscape', true)).toBe('column');
    expect(defaultLayout('world', true, false, 'portrait')).toBe('focus');
    expect(defaultLayout('world', false, false, 'landscape')).toBe('column');
    expect(defaultLayout('basic', false, false, 'portrait')).toBe('classic');
    expect(pickedLayout('cockpit', 'world')).toBe('cockpit');
    expect(pickedLayout('players', 'world')).toBeUndefined();
    expect(pickedLayout('focus', 'world')).toBe('focus');
    expect(defaultLayout('world')).toBe('cockpit');
    expect(defaultLayout('youtube')).toBe('column');
    // An Experience is Cockpit whatever its background (Lite runs it on Basic).
    expect(defaultLayout('basic', true)).toBe('cockpit');
    expect(defaultLayout('youtube', true)).toBe('cockpit');
  });

  it('offers Classic, Cockpit, Column and Focus everywhere (review v3); H cycles them', () => {
    // The experimental bottom bar (H1) is offered last.
    const all = ['classic', 'cockpit', 'column', 'focus', 'bottom'];
    for (const bg of ['basic', 'world', 'youtube'] as const) {
      expect(layoutChoices(bg)).toEqual(all);
      expect(layoutChoices(bg, true)).toEqual(all);
    }
    expect(nextLayout('classic', 'basic')).toBe('cockpit');
    expect(nextLayout('column', 'basic')).toBe('focus');
    expect(nextLayout('focus', 'basic')).toBe('classic');
    // H leaves the experimental bottom bar out; from it, H goes back to Classic.
    expect(nextLayout('bottom', 'basic')).toBe('classic');
    // A retired layout is not in the list: H moves on to the first one.
    expect(nextLayout('immersive', 'world')).toBe('classic');
  });

  it('reads a stored layout: kept when offered, the background default when retired', () => {
    expect(layoutKindOf('solo', 'basic')).toBe('classic');
    expect(layoutKindOf('players', 'basic')).toBe('classic');
    expect(layoutKindOf('classic', 'world')).toBe('classic');
    expect(layoutKindOf('column', 'world')).toBe('column');
    expect(layoutKindOf('focus', 'youtube')).toBe('focus'); // a layout again (review v3)
    expect(layoutKindOf('immersive', 'basic')).toBe('classic');
    expect(layoutKindOf('immersive', 'world')).toBe('cockpit');
    expect(layoutKindOf('tunnelTime', 'youtube')).toBe('column');
    // Solo is an untouched default off Basic and in an Experience: the background decides.
    expect(layoutKindOf('solo', 'world')).toBe('cockpit');
    expect(layoutKindOf('solo', 'basic', true)).toBe('cockpit');
  });

  it('stores Classic as solo / players on Basic only; elsewhere as classic', () => {
    expect(storedHud('classic', false)).toBe('solo');
    expect(storedHud('classic', true)).toBe('players');
    expect(storedHud('classic', true, false)).toBe('classic');
    expect(storedHud('cockpit', true, false)).toBe('cockpit');
    expect(plainTilesOf('basic')).toBe(true);
    expect(plainTilesOf('basic', true)).toBe(false);
    expect(plainTilesOf('world')).toBe(false);
    // What is stored reads back as the same layout.
    for (const bg of ['basic', 'world', 'youtube'] as const) {
      for (const kind of ['classic', 'cockpit', 'column', 'focus'] as const) {
        expect(layoutKindOf(storedHud(kind, true, plainTilesOf(bg)), bg)).toBe(kind);
      }
    }
  });

  it('has room for the riders in every offered layout but Focus, one tile for the room', () => {
    for (const kind of layoutChoices()) expect(supportsRiders(kind)).toBe(kind !== 'focus');
  });
});

describe('a group with the new HUD (H28)', () => {
  it('rides in Cockpit on Basic too; the other backgrounds keep their default', () => {
    expect(defaultLayout('basic', false, true)).toBe('cockpit');
    expect(defaultLayout('world', false, true)).toBe('cockpit');
    expect(defaultLayout('youtube', false, true)).toBe('column');
  });

  it('reads the old tiles as nothing chosen, and stores Classic outright', () => {
    expect(layoutKindOf('players', 'basic', false, true)).toBe('cockpit');
    expect(layoutKindOf('classic', 'basic', false, true)).toBe('classic');
    expect(storedHud('classic', true, plainTilesOf('basic', false, true))).toBe('classic');
  });
});
