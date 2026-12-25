import type { MessageKey } from '../i18n';

/** localStorage key of the app tour (R14); bump the suffix to show a rewritten tour again. */
export const APP_TOUR_KEY = 'tour.app.v1';
/** `?tour=app` on Start opens the tour (the "Show me around" button of How it works). */
export const APP_TOUR_PARAM = 'tour';
export const APP_TOUR_VALUE = 'app';

export interface AppTourStep {
  id: 'today' | 'modes' | 'tabs' | 'me';
  /** Selectors tried in order; the first visible one is outlined. */
  targets: string[];
  title: MessageKey;
  body: MessageKey;
}

/** Four short steps around the app frame, from today's ride to the Me tab. */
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
    id: 'me',
    targets: ['[data-testid="nav-profile"]'],
    title: 'tour.app.steps.me.title',
    body: 'tour.app.steps.me.body',
  },
];
