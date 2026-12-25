/**
 * Adds one ride to the app's built-in content while Vite serves it, without writing a file: a ride
 * that is still being directed can be watched in the real app and can never be committed to the
 * catalogue by accident. Used by scripts/experience-studio.ts.
 */
export interface StudioRide {
  workout: unknown;
  experience: { id: string };
  director: unknown;
}

/** The modules that load built-in content, and what is put in where. */
const PATCHES: Record<string, (ride: StudioRide) => [find: string, put: string][]> = {
  'src/client/data/builtin.ts': (r) => [
    [
      "load('workout', workoutFiles,",
      `load('workout', { ...workoutFiles, studio: ${JSON.stringify(r.workout)} },`,
    ],
    [
      'withHints(experienceFiles)',
      `withHints({ ...experienceFiles, studio: ${JSON.stringify(r.experience)} })`,
    ],
  ],
  'src/client/data/director.ts': (r) => [
    [
      'const raw = files[',
      `const raw = experienceId === ${JSON.stringify(r.experience.id)} ? ${JSON.stringify(r.director)} : files[`,
    ],
  ],
};

export const STUDIO_MODULES: readonly string[] = Object.keys(PATCHES);

/** The module's code with the ride in it; undefined = not a module that loads content. */
export function withStudioRide(file: string, code: string, ride: StudioRide): string | undefined {
  const path = file.replaceAll('\\', '/').split('?')[0]!;
  const key = STUDIO_MODULES.find((m) => path.endsWith(`/${m}`));
  if (!key) return undefined;
  return PATCHES[key]!(ride).reduce((out, [find, put]) => {
    if (!out.includes(find)) throw new Error(`${key} has changed: "${find}" is not there any more`);
    return out.replace(find, () => put);
  }, code);
}
