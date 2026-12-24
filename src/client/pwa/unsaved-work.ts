/** Screens with unsaved work mark it here, so the app never reloads itself over it. */
const holders = new Set<symbol>();

export function hasUnsavedWork(): boolean {
  return holders.size > 0;
}

/** Marks unsaved work until the returned function is called (fits a `useEffect`). */
export function holdUnsavedWork(): () => void {
  const holder = Symbol('unsaved');
  holders.add(holder);
  return () => void holders.delete(holder);
}
