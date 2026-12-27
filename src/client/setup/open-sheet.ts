import { fireEvent, screen, within } from '@testing-library/react';

/** For tests: opens the sheet of one setup row (closing another first) and searches only in it. */
export async function openSheet(id: string): Promise<ReturnType<typeof within>> {
  if (!screen.queryByTestId(`sheet-${id}`)) {
    closeSheet();
    fireEvent.click(await screen.findByTestId(`row-${id}`));
  }
  return within(screen.getByTestId(`sheet-${id}`));
}

export function closeSheet(): void {
  const done = screen.queryByTestId('sheet-done');
  if (done) fireEvent.click(done);
}
