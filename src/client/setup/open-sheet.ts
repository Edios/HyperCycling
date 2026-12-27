import { fireEvent, screen, within } from '@testing-library/react';

const SHEET_OF = {
  music: 'sound',
  voice: 'sound',
  signals: 'sound',
  screen: 'screen',
  bike: 'devices',
  who: 'devices',
} as const;

/** For tests: opens the sheet with one topic (closing another first) and searches only in it. */
export async function openSheet(part: keyof typeof SHEET_OF): Promise<ReturnType<typeof within>> {
  const id = SHEET_OF[part];
  if (!screen.queryByTestId(`sheet-${id}`)) {
    closeSheet();
    fireEvent.click(await screen.findByTestId(`tile-${id}`));
  }
  return within(screen.getByTestId(part === 'screen' ? 'sheet-screen' : `part-${part}`));
}

export function closeSheet(): void {
  const done = screen.queryByTestId('sheet-done');
  if (done) fireEvent.click(done);
}
