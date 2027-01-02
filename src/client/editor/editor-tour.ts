import type { MessageKey } from '../i18n';

/** localStorage key of the editor tour; bump the suffix to show a rewritten tour to everyone again. */
export const EDITOR_TOUR_KEY = 'tour.editor.v2';

type StepId = 'timeline' | 'list' | 'add' | 'recipes' | 'views' | 'order' | 'music' | 'save';

export interface EditorTourStep {
  id: StepId;
  /** Selectors tried in order; the first visible one is outlined. */
  targets: string[];
  title: MessageKey;
  body: MessageKey;
}

const step = (id: StepId, ...targets: string[]): EditorTourStep => ({
  id,
  targets,
  title: `tour.editor.steps.${id}.title`,
  body: `tour.editor.steps.${id}.body`,
});

const LIST = '[data-tour="list"]';

const start = [
  step('timeline', '[data-tour="timeline"]'),
  step('list', LIST, '[data-testid="block-table"]'),
  step('add', '[data-tour="palette"]'),
  step('recipes', '[data-tour="recipes"]'),
];
const end = [step('music', '[data-tour="music"]'), step('save', '[data-tour="save"]')];

/** Seven short steps, in the order a first workout is built. */
export const EDITOR_TOUR_STEPS: readonly EditorTourStep[] = [
  ...start,
  step('views', '[data-tour="views"]'),
  ...end,
];

/** A phone has one view: its fifth step tells how to move and copy blocks instead. */
export const EDITOR_TOUR_STEPS_PHONE: readonly EditorTourStep[] = [
  ...start,
  step('order', LIST),
  ...end,
];
