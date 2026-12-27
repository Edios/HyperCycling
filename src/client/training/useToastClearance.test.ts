import { describe, expect, it } from 'vitest';
import { clearBottom } from './useToastClearance';

const box = (left: number, top: number, right: number, bottom: number) => ({
  left,
  top,
  right,
  bottom,
});

describe('notes stay off the buttons of the ride', () => {
  it('stands above the topmost button when it would cover one', () => {
    const buttons = [box(200, 340, 600, 388), box(200, 290, 600, 338)];
    expect(clearBottom(box(150, 330, 700, 386), buttons, 390)).toBe(108);
  });
  it('stays where it is when it covers nothing', () => {
    expect(clearBottom(box(100, 700, 300, 750), [box(30, 360, 360, 410)], 844)).toBeNull();
    expect(clearBottom(box(100, 700, 300, 750), [], 844)).toBeNull();
  });
  it('does not leave the screen, and ignores a control bar that is not laid out', () => {
    expect(clearBottom(box(0, 10, 600, 300), [box(0, 100, 600, 150)], 330)).toBeNull();
    expect(clearBottom(box(0, 0, 600, 300), [box(0, 0, 0, 0)], 330)).toBeNull();
  });
});
