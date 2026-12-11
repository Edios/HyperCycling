import type { MessageKey } from '../i18n';

/** localStorage key of the app tour (R14); bump the suffix to show a rewritten tour again. */
export const APP_TOUR_KEY = 'tour.app.v1';
/** `?tour=app` on Start opens the tour (the "Show me around" button of How it works). */
export const APP_TOUR_PARAM = 'tour';
export const APP_TOUR_VALUE = 'app';

export interface AppTourStep {
  id: 'today' | 'modes' | 'tabs' | 'help' | 'profile' | 'settings';
  /** Selectors tried in order; the first visible one is outlined. */
  targets: string[];
  title: MessageKey;
  body: MessageKey;
}

/** Six short steps around the app frame of redesign v3, from today's ride to Settings. */
export const APP_TOUR_STEPS: readonly AppTourStep[] = [
  {
    id: 'today',
    targets: ['[data-testid="home-today"]'],
    title: 'tour.app.steps.today.title',
    body: 'tour.app.steps.today.body',
  },
  {
    id: 'modes',
    targets: ['[data-tour="modes"]'],
    title: 'tour.app.steps.modes.title',
    body: 'tour.app.steps.modes.body',
  },
  {
    id: 'tabs',
    targets: ['[data-testid="app-tabs"]'],
    title: 'tour.app.steps.tabs.title',
    body: 'tour.app.steps.tabs.body',
  },
  {
    id: 'help',
    targets: ['[data-testid="nav-how-it-works"]'],
    title: 'tour.app.steps.help.title',
    body: 'tour.app.steps.help.body',
  },
  {
    id: 'profile',
    targets: ['[data-testid="nav-profile"]'],
    title: 'tour.app.steps.profile.title',
    body: 'tour.app.steps.profile.body',
  },
  {
    id: 'settings',
    targets: ['[data-testid="nav-settings"]'],
    title: 'tour.app.steps.settings.title',
    body: 'tour.app.steps.settings.body',
  },
];
