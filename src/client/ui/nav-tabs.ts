import type { MessageKey } from '../i18n';
import type { IconName } from './Icon';

/** The five main tabs: the phone's bottom bar and the PC sidebar. */
export type TabId = 'home' | 'free' | 'exp' | 'plan' | 'me';
/** The two extra entries of the PC sidebar; on a phone they live inside a main tab. */
export type ExtraId = 'music' | 'editor';
export type SectionId = TabId | ExtraId;

export interface Tab<Id extends SectionId = TabId> {
  id: Id;
  /** Where the tab leads. */
  to: string;
  labelKey: MessageKey;
  icon: IconName;
  /** Colour of the active tab (a CSS custom property from tokens.css). */
  color: string;
  /** Path prefixes that belong to this tab (the active state). */
  match: readonly string[];
  testId: string;
}

/** The main tabs, in menu order. */
export const TABS: readonly Tab[] = [
  {
    id: 'home',
    to: '/',
    labelKey: 'nav.home',
    icon: 'home',
    color: 'var(--acc)',
    match: [],
    testId: 'nav-home',
  },
  {
    id: 'free',
    to: '/freestyle',
    labelKey: 'nav.trainings',
    icon: 'freestyle',
    color: 'var(--free)',
    match: ['/freestyle'],
    testId: 'nav-freestyle',
  },
  {
    id: 'exp',
    to: '/experiences',
    labelKey: 'nav.experience',
    icon: 'experience',
    color: 'var(--exp)',
    match: ['/experiences'],
    testId: 'nav-experience',
  },
  {
    id: 'plan',
    to: '/plan',
    labelKey: 'nav.plan',
    icon: 'plan',
    color: 'var(--plan)',
    match: ['/plan', '/plans'],
    testId: 'nav-plan',
  },
  {
    id: 'me',
    to: '/profile',
    labelKey: 'nav.me',
    icon: 'profile',
    color: 'var(--acc)',
    match: ['/profile', '/settings', '/players', '/how-it-works', '/whats-new', '/test'],
    testId: 'nav-profile',
  },
];

/** Music and Editor: listed under the tabs on a PC or tablet screen. */
export const EXTRA_TABS: readonly (Tab<ExtraId> & { parent: TabId })[] = [
  {
    id: 'music',
    to: '/music',
    labelKey: 'nav.music',
    icon: 'music',
    color: 'var(--acc)',
    match: ['/music'],
    testId: 'nav-music',
    parent: 'me',
  },
  {
    id: 'editor',
    to: '/editor/new',
    labelKey: 'nav.editor',
    icon: 'editor',
    color: 'var(--acc)',
    match: ['/editor'],
    testId: 'nav-editor',
    parent: 'free',
  },
];

/** The screens wide and tall enough for the PC sidebar with its extra entries. */
export const EXTRAS_QUERY = '(min-width: 761px) and (min-height: 600px)';

const owns = (pathname: string, match: readonly string[]): boolean =>
  match.some((m) => pathname === m || pathname.startsWith(`${m}/`));

/** The section a path belongs to; Music and Editor count as their own. */
export function sectionOf(pathname: string): SectionId | undefined {
  if (pathname === '/' || pathname === '') return 'home';
  return [...TABS, ...EXTRA_TABS].find((tab) => owns(pathname, tab.match))?.id;
}

/**
 * The entry to light for a path. Without the sidebar extras (a phone) Music belongs to Me and the
 * editor to Workouts. The ride setup lights the tab its ride belongs to (`search` is its query: an
 * Experience, a plan session or its easy ride, else Workouts); the summary lights nothing.
 */
export function activeTab(pathname: string, extras = false, search = ''): SectionId | undefined {
  if (isFlowScreen(pathname)) {
    const query = new URLSearchParams(search);
    if (query.has('exp')) return 'exp';
    return query.has('plan') || query.has('extra') ? 'plan' : 'free';
  }
  const section = sectionOf(pathname);
  if (extras) return section;
  return EXTRA_TABS.find((tab) => tab.id === section)?.parent ?? section;
}

/**
 * Screens that are a step of a flow rather than a place (audit A9): the ride setup. On a phone
 * they show a back arrow; the bottom tab bar stays, under their own bar (Start).
 */
export function isFlowScreen(pathname: string): boolean {
  return pathname.startsWith('/setup/');
}
