import type { MessageKey } from '../i18n';
import type { IconName } from './Icon';

export type TabId = 'home' | 'plan' | 'free' | 'exp' | 'music' | 'editor';

export interface Tab {
  id: TabId;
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

/** The six main tabs, in menu order: the phone's bottom bar and the PC sidebar. */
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
    id: 'plan',
    to: '/plan',
    labelKey: 'nav.plan',
    icon: 'plan',
    color: 'var(--plan)',
    match: ['/plan', '/plans'],
    testId: 'nav-plan',
  },
  {
    id: 'free',
    to: '/freestyle',
    labelKey: 'nav.freestyle',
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
    id: 'music',
    to: '/music',
    labelKey: 'nav.music',
    icon: 'music',
    color: 'var(--acc)',
    match: ['/music'],
    testId: 'nav-music',
  },
  {
    id: 'editor',
    to: '/editor/new',
    labelKey: 'nav.editor',
    icon: 'editor',
    color: 'var(--acc)',
    match: ['/editor'],
    testId: 'nav-editor',
  },
];

/**
 * The tab a path belongs to. Screens outside the tabs (settings, players, setup, summary, help)
 * light no tab.
 */
export function activeTab(pathname: string): TabId | undefined {
  if (pathname === '/' || pathname === '') return 'home';
  return TABS.find((tab) => tab.match.some((m) => pathname === m || pathname.startsWith(`${m}/`)))
    ?.id;
}

/**
 * Screens that are a step of a flow rather than a place (audit A9): the ride setup. On a phone
 * they hide the bottom tab bar and show a back arrow; their own bar (Start) is all they need.
 */
export function isFlowScreen(pathname: string): boolean {
  return pathname.startsWith('/setup/');
}
