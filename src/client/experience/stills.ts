/**
 * One still picture per scene, drawn by the app's own world engine (scripts/experience-stills.ts,
 * nothing from outside). It is what a door and a chapter show until, or instead of, the live clip.
 */
const files = import.meta.glob<string>('./stills/*.webp', {
  eager: true,
  import: 'default',
  query: '?url',
});

export const stillOf = (look: string | undefined): string | undefined =>
  look === undefined ? undefined : files[`./stills/${look}.webp`];
